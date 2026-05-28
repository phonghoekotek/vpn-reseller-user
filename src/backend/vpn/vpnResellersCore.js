import { getSecret } from "wix-secrets-backend";
import { fetch } from "wix-fetch";
import { currentMember } from "wix-members-backend";
import { orders } from "wix-pricing-plans-backend";
import wixData from "wix-data";
import crypto from "crypto";
import { webMethod, Permissions } from "wix-web-module";
import {
  VPN_ACCOUNTS_COLLECTION,
  BASE_URL,
  VPN_SITE_SETTINGS_COLLECTION,
  DEFAULT_FILE_NAME_PATTERNS,
  ORDER_STATUS,
} from "../../public/config";

let serversCache = {
  data: null,
  expiresAt: 0,
};

// =========================
// CONFIG
// =========================
const SERVER_CACHE_MS = 60 * 1000;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

class VpnApiError extends Error {
  constructor(message, status, payload) {
    super(message);
    this.name = "VpnApiError";
    this.status = status;
    this.payload = payload;
  }
}

export async function getMyExistingVpnAccountSummary() {
  const member = await currentMember.getMember();

  if (!member?._id) {
    return {
      ok: false,
      hasAccount: false,
      message: "Login required",
    };
  }

  const res = await wixData
    .query(VPN_ACCOUNTS_COLLECTION)
    .eq("memberId", String(member._id))
    .descending("_createdDate")
    .limit(1)
    .find({ suppressAuth: true });

  if (!res.items.length) {
    return {
      ok: true,
      hasAccount: false,
    };
  }

  const account = res.items[0];

  return {
    ok: true,
    // hasAccount: !!account?.vpnAccountExternalId,
    hasAccount: true,
    data: {
      username: account.vpnUsername || "",
      status: account.status || "",
      subscriptionExpiresAt: account.subscriptionExpiresAt || null,
      vpnAccountExternalId: account.vpnAccountExternalId || null,
    },
  };
}

async function getConfigFileNamePatterns() {
  const result = await wixData
    .query(VPN_SITE_SETTINGS_COLLECTION)
    .limit(1)
    .find({ suppressAuth: true });

  const item = result.items?.[0];
  const rawJson = item?.configFileNamePatternsJson;

  const brandName = item?.brandName || "VPN Resellers";

  if (!rawJson) {
    return {
      ...DEFAULT_FILE_NAME_PATTERNS,
      brandName,
    };
  }

  try {
    const parsed = JSON.parse(rawJson);

    return {
      brandName,

      openVpnFileNamePattern:
        parsed?.openVpnFileNamePattern ||
        DEFAULT_FILE_NAME_PATTERNS.openVpnFileNamePattern,

      wireguardFileNamePattern:
        parsed?.wireguardFileNamePattern ||
        DEFAULT_FILE_NAME_PATTERNS.wireguardFileNamePattern,
    };
  } catch (error) {
    console.error("Invalid configFileNamePatternsJson:", error);

    return {
      ...DEFAULT_FILE_NAME_PATTERNS,
      brandName,
    };
  }
}

function sanitizeFileNamePart(value, fallback = "") {
  return String(value || fallback || "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[\/\\?%*:|"<>]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function renderFileNameTemplate(
  template,
  { brandName = "", vpnUsername = "", serverName = "", portName = "" } = {}
) {
  const values = {
    brandName: sanitizeFileNamePart(brandName, "vpn"),
    vpnUsername: sanitizeFileNamePart(vpnUsername, "user"),
    serverName: sanitizeFileNamePart(serverName, "server"),
    portName: sanitizeFileNamePart(portName, "port"),
  };

  return String(template || "").replace(
    /\{\{\s*(brandName|vpnUsername|serverName|portName)\s*\}\}/g,
    (_, key) => values[key] || ""
  );
}

export async function checkUsername(username) {
  try {
    if (!username || !username.trim()) {
      return {
        ok: false,
        exists: false,
        valid: false,
        message: "Username is required",
      };
    }

    const token = await getSecret("VPN_RESELLERS_TOKEN");

    const response = await fetch(
      `${BASE_URL}/accounts/check_username?username=${encodeURIComponent(
        username.trim()
      )}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
      }
    );

    const data = await response.json();
    const code = data?.code ?? response.status;
    const message = data?.message || "Unknown response";

    if (code === 200) {
      return {
        ok: true,
        exists: false,
        valid: true,
        message: message,
        raw: data,
      };
    }

    if (code === 422) {
      return {
        ok: true,
        exists: true,
        valid: false,
        message:
          data?.errors?.username?.[0] || "The username has already been taken.",
        raw: data,
      };
    }

    return {
      ok: false,
      exists: false,
      valid: false,
      message,
      raw: data,
    };
  } catch (error) {
    return {
      ok: false,
      exists: false,
      valid: false,
      message: error?.message || "Unexpected error while checking username",
    };
  }
}

export async function changeVpnAccount() {}

async function getPasswordKey() {
  const secret = await getSecret("VPN_PASSWORD_SECRET");

  if (!secret) {
    throw new Error("Missing VPN_PASSWORD_SECRET");
  }

  return crypto.createHash("sha256").update(secret).digest();
}

export async function encryptPassword(password) {
  const key = await getPasswordKey();
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv("aes-256-cbc", key, iv);

  let encrypted = cipher.update(String(password), "utf8", "base64");
  encrypted += cipher.final("base64");

  return {
    encryptedPassword: encrypted,
    passwordIv: iv.toString("base64"),
  };
}

export async function decryptPassword(encryptedPassword, passwordIv) {
  const key = await getPasswordKey();
  const iv = Buffer.from(passwordIv, "base64");
  const decipher = crypto.createDecipheriv("aes-256-cbc", key, iv);

  let decrypted = decipher.update(String(encryptedPassword), "base64", "utf8");
  decrypted += decipher.final("utf8");

  return decrypted;
}

async function readStoredPassword(account) {
  if (!account?.vpnPassword) {
    return "";
  }

  if (!account?.vpnPasswordIv) {
    return account.vpnPassword;
  }

  return decryptPassword(account.vpnPassword, account.vpnPasswordIv);
}

export async function finalizePendingVpnAccount({
  memberId,
  crmContactId,
  pricingPlanOrderId,
  subscriptionId,
  planId = null,
  planName = null,
  subscriptionExpiresAt = null,
}) {
  try {
    const pendingRes = await wixData
      .query(VPN_ACCOUNTS_COLLECTION)
      .eq("memberId", String(memberId))
      .eq("status", "Pending")
      .descending("_createdDate")
      .limit(1)
      .find({ suppressAuth: true });

    if (!pendingRes.items.length) {
      return { ok: false, message: "No pending VPN account found" };
    }

    const pending = pendingRes.items[0];
    const password = await readStoredPassword(pending);

    if (!crmContactId || !String(crmContactId).trim()) {
      return { ok: false, message: "CRM contact ID is required" };
    }

    if (!subscriptionId || !String(subscriptionId).trim()) {
      return { ok: false, message: "Subscription ID is required" };
    }

    const createRes = await createVpnAccount({
      username: pending.vpnUsername,
      password,
    });

    if (!createRes.ok) {
      return createRes;
    }

    const apiAccount = createRes?.data?.data || {};
    const effectivePlanId = planId ? String(planId) : pending.planId;
    const effectivePlanName = planName ? String(planName) : pending.planName;

    const resolvedAccountExpiresAt = subscriptionExpiresAt
      ? new Date(subscriptionExpiresAt)
      : apiAccount.expired_at
      ? new Date(
          String(apiAccount.expired_at).includes("T")
            ? apiAccount.expired_at
            : String(apiAccount.expired_at).replace(" ", "T") + "Z"
        )
      : null;

    const updated = await wixData.update(
      VPN_ACCOUNTS_COLLECTION,
      {
        ...pending,
        crmContactId: String(crmContactId),
        memberId: String(memberId),
        pricingPlanOrderId: pricingPlanOrderId
          ? String(pricingPlanOrderId)
          : null,
        subscriptionId: String(subscriptionId),
        planId: effectivePlanId,
        planName: effectivePlanName,

        vpnAccountExternalId:
          apiAccount.id != null ? String(apiAccount.id) : null,

        // trạng thái nội bộ
        status: "Active",

        // trạng thái từ API
        apiAccountStatus: apiAccount.status || null,

        wgIp: apiAccount.wg_ip || null,
        wgPrivateKey: apiAccount.wg_private_key || null,
        wgPublicKey: apiAccount.wg_public_key || null,

        apiCreatedAt: apiAccount.created
          ? new Date(
              String(apiAccount.created).includes("T")
                ? apiAccount.created
                : String(apiAccount.created).replace(" ", "T") + "Z"
            )
          : new Date(),

        apiUpdatedAt: apiAccount.updated
          ? new Date(
              String(apiAccount.updated).includes("T")
                ? apiAccount.updated
                : String(apiAccount.updated).replace(" ", "T") + "Z"
            )
          : new Date(),
        subscriptionExpiresAt: resolvedAccountExpiresAt,
      },
      { suppressAuth: true }
    );

    return {
      ok: true,
      message: "VPN account finalized successfully",
      savedItem: updated,
    };
  } catch (error) {
    return {
      ok: false,
      message: error?.message || "Failed to finalize pending VPN account",
    };
  }
}

export async function createVpnAccount({ username, password }) {
  try {
    if (!username || !username.trim()) {
      return { ok: false, message: "Username is required" };
    }

    if (!password || !password.trim()) {
      return { ok: false, message: "Password is required" };
    }

    let data;
    let code;
    let isSuccess = false;

    const token = await getSecret("VPN_RESELLERS_TOKEN");

    const response = await fetch(`${BASE_URL}/accounts`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        username: username.trim(),
        password: password,
      }),
    });

    data = await response.json();
    code = data?.code ?? response.status;
    isSuccess = response.ok || code === 200 || code === 201;

    if (!isSuccess) {
      return {
        ok: false,
        message: data?.message || "Failed to create account",
        raw: data,
      };
    }

    const apiAccount = data?.data;

    if (!apiAccount) {
      return {
        ok: false,
        message: "API succeeded but returned no account data",
        raw: data,
      };
    }

    return {
      ok: true,
      message: "VPN account created successfully",
      data,
    };
  } catch (error) {
    return {
      ok: false,
      message: error?.message || "Unexpected error while creating account",
    };
  }
}

function formatDateForVpnApi(value) {
  if (!value) return null;

  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date.toISOString().slice(0, 10);
}

export async function expireVpnAccount({ vpnAccountExternalId, expiresAt }) {
  const accountValue = String(vpnAccountExternalId || "").trim();

  if (!accountValue) {
    throw new Error("vpnAccountExternalId is required");
  }

  const expireAt = formatDateForVpnApi(expiresAt);

  if (!expireAt) {
    throw new Error("expire_at is required");
  }

  return callVpnApi(
    `/accounts/${encodeURIComponent(accountValue)}/expire`,
    "PUT",
    {
      expire_at: expireAt,
    }
  );
}

export async function callVpnApi(path, method = "PUT", payload = null) {
  const token = await getSecret("VPN_RESELLERS_TOKEN");

  const options = {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
  };

  if (payload) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(payload);
  }

  const res = await fetch(`${BASE_URL}${path}`, options);

  let body = {};
  try {
    body = await res.json();
  } catch (e) {
    body = { message: "Invalid JSON response from VPN API" };
  }

  if (!res.ok || body?.code >= 400) {
    throw new VpnApiError(
      body?.message || `VPN API error ${res.status}`,
      res.status,
      body
    );
  }

  return body;
}
export async function enableVpnAccount(account) {
  return callVpnApi(`/accounts/${encodeURIComponent(account)}/enable`, "PUT");
}

export async function disableVpnAccount(account) {
  return callVpnApi(`/accounts/${encodeURIComponent(account)}/disable`, "PUT");
}

export async function deleteVpnAccount({ vpnAccountExternalId }) {
  try {
    const accountValue = String(vpnAccountExternalId || "").trim();

    if (!accountValue) {
      return {
        ok: false,
        code: 400,
        message: "vpnAccountExternalId is required",
      };
    }

    const token = await getSecret("VPN_RESELLERS_TOKEN");

    const response = await fetch(
      `${BASE_URL}/accounts/${encodeURIComponent(accountValue)}`,
      {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
      }
    );

    let data = null;
    try {
      data = await response.json();
    } catch (e) {
      data = null;
    }

    const code = data?.code ?? response.status;

    return {
      ok: code === 200,
      code,
      message:
        data?.message ||
        (code === 200
          ? "VPN account deleted successfully"
          : "Failed to delete VPN account"),
      raw: data,
    };
  } catch (error) {
    return {
      ok: false,
      code: 500,
      message: error?.message || "Unexpected error while deleting VPN account",
    };
  }
}

export async function getMyActivePlan() {
  try {
    const member = await currentMember.getMember();

    if (!member?._id) {
      return { ok: false, message: "Login required" };
    }

    const result = await orders.listCurrentMemberOrders();
    const activeOrder = (result || []).find(
      (order) => order.status === ORDER_STATUS.ACTIVE
    );

    if (!activeOrder) {
      return { ok: false, message: "No active subscription found" };
    }

    return {
      ok: true,
      orderId: activeOrder._id,
      planId: activeOrder.planId,
      subscriptionId: activeOrder.subscriptionId,
      planName: activeOrder.planName || "Active Plan",
      order: activeOrder,
    };
  } catch (error) {
    return {
      ok: false,
      message: error?.message || "Failed to load active plan",
    };
  }
}

function buildTextDownloadDataUrl(
  content,
  mimeType = "text/plain;charset=utf-8"
) {
  return `data:${mimeType},${encodeURIComponent(content)}`;
}

async function listVpnServers() {
  if (serversCache.data && Date.now() < serversCache.expiresAt) {
    return serversCache.data;
  }

  const token = await getSecret("VPN_RESELLERS_TOKEN");

  const response = await fetch(`${BASE_URL}/servers`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
  });

  const json = await response.json();

  if (!response.ok) {
    throw new Error(json?.message || "Failed to load VPN servers");
  }

  const data = Array.isArray(json?.data) ? json.data : [];

  serversCache = {
    data,
    expiresAt: Date.now() + SERVER_CACHE_MS,
  };

  return data;
}

function getApiItemId(item) {
  return String(
    item?.id ??
      item?._id ??
      item?.server_id ??
      item?.port_id ??
      item?.value ??
      ""
  ).trim();
}

function getServerDisplayName(server, serverId) {
  return (
    server?.name ||
    server?.server_name ||
    server?.hostname ||
    server?.host ||
    server?.domain ||
    server?.address ||
    server?.ip ||
    `server-${serverId}`
  );
}

function getPortDisplayName(port, portId) {
  const name = port?.name || port?.port_name || port?.title || port?.label;

  if (name) return name;

  const protocol = port?.protocol || port?.type || "";
  const number =
    port?.port || port?.number || port?.value || port?.id || portId;

  if (protocol && number) {
    return `${protocol}-${number}`;
  }

  return `port-${number || portId}`;
}

async function resolveServerName(serverId) {
  const servers = await listVpnServers();

  const server = servers.find(
    (item) => getApiItemId(item) === String(serverId)
  );

  if (!server) {
    console.warn("[resolveServerName] Server not found:", serverId, servers);
    return `server-${serverId}`;
  }

  return getServerDisplayName(server, serverId);
}

async function resolvePortName(portId) {
  const ports = await listVpnPorts();

  const port = ports.find((item) => getApiItemId(item) === String(portId));

  if (!port) {
    console.warn("[resolvePortName] Port not found:", portId, ports);
    return `port-${portId}`;
  }

  return getPortDisplayName(port, portId);
}

export async function getVpnServerOptions() {
  try {
    const servers = await listVpnServers();

    return {
      ok: true,
      data: servers,
    };
  } catch (error) {
    return {
      ok: false,
      message: error?.message || "Failed to load VPN servers",
    };
  }
}

export async function getVpnPortOptions() {
  try {
    const ports = await listVpnPorts();

    return {
      ok: true,
      data: ports,
    };
  } catch (error) {
    return {
      ok: false,
      message: error?.message || "Failed to load VPN ports",
    };
  }
}

export async function generateWireguardDownload({ serverId, username }) {
  try {
    if (!serverId) {
      return { ok: false, message: "Server is required" };
    }

    const member = await currentMember.getMember();

    if (!member?._id) {
      return { ok: false, message: "Login required" };
    }

    if (!serverId) {
      return { ok: false, message: "Server is required" };
    }

    const accountRes = await wixData
      .query(VPN_ACCOUNTS_COLLECTION)
      .eq("memberId", String(member._id))
      .descending("_createdDate")
      .limit(1)
      .find({ suppressAuth: true });

    if (!accountRes.items.length) {
      return { ok: false, message: "No VPN account found" };
    }

    const account = accountRes.items[0];

    if (!account?.vpnAccountExternalId) {
      return { ok: false, message: "VPN account is not ready yet" };
    }

    const wgConfig = await getWireGuardConfig({
      serverId: String(serverId),
      accountId: String(account.vpnAccountExternalId),
    });

    if (!wgConfig?.content) {
      return { ok: false, message: "Failed to generate WireGuard config" };
    }

    const patterns = await getConfigFileNamePatterns();
    const serverName = await resolveServerName(serverId);

    const filename = renderFileNameTemplate(patterns.wireguardFileNamePattern, {
      brandName: patterns.brandName,
      vpnUsername: username || account.vpnUsername,
      serverName,
    });

    return {
      ok: true,
      data: {
        url: buildTextDownloadDataUrl(wgConfig.content),
        filename,
      },
    };
  } catch (error) {
    return {
      ok: false,
      message: error?.message || "Failed to generate WireGuard config",
    };
  }
}

export async function generateOpenvpnDownload({ serverId, portId, username }) {
  try {
    if (!serverId) {
      return { ok: false, message: "Server is required" };
    }

    const member = await currentMember.getMember();

    if (!member?._id) {
      return { ok: false, message: "Login required" };
    }

    if (!serverId) {
      return { ok: false, message: "Server is required" };
    }

    if (!portId) {
      return { ok: false, message: "Port is required" };
    }

    const accountRes = await wixData
      .query(VPN_ACCOUNTS_COLLECTION)
      .eq("memberId", String(member._id))
      .descending("_createdDate")
      .limit(1)
      .find({ suppressAuth: true });

    if (!accountRes.items.length) {
      return { ok: false, message: "No VPN account found" };
    }

    const account = accountRes.items[0];

    if (!account?.vpnAccountExternalId) {
      return { ok: false, message: "VPN account is not ready yet" };
    }

    const ovpnConfig = await getOpenVpnConfig({
      serverId: String(serverId),
      portId: String(portId),
    });

    if (!ovpnConfig?.content) {
      return { ok: false, message: "Failed to generate OpenVPN config" };
    }

    const patterns = await getConfigFileNamePatterns();

    const [serverName, portName] = await Promise.all([
      resolveServerName(serverId),
      resolvePortName(portId),
    ]);

    const filename = renderFileNameTemplate(patterns.openVpnFileNamePattern, {
      brandName: patterns.brandName,
      vpnUsername: username || account.vpnUsername,
      serverName,
      portName,
    });

    return {
      ok: true,
      data: {
        url: buildTextDownloadDataUrl(ovpnConfig.content),
        filename,
      },
    };
  } catch (error) {
    return {
      ok: false,
      message: error?.message || "Failed to generate OpenVPN config",
    };
  }
}

export async function listVpnPorts() {
  const token = await getSecret("VPN_RESELLERS_TOKEN");

  const response = await fetch(`${BASE_URL}/ports`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
  });

  const json = await response.json();

  if (!response.ok || json?.code !== 200) {
    throw new Error(json?.message || "Failed to load VPN ports");
  }

  return Array.isArray(json?.data) ? json.data : [];
}

async function getOpenVpnConfig({ serverId, portId }) {
  const token = await getSecret("VPN_RESELLERS_TOKEN");

  const response = await fetch(
    `${BASE_URL}/configuration/openvpn?server_id=${encodeURIComponent(
      serverId
    )}&port_id=${encodeURIComponent(portId)}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
    }
  );

  const json = await response.json();

  if (!response.ok || json?.code !== 200) {
    throw new Error(json?.message || "Failed to load OpenVPN config");
  }

  return json?.data || null;
}

async function getWireGuardConfig({ serverId, accountId }) {
  const token = await getSecret("VPN_RESELLERS_TOKEN");

  const response = await fetch(
    `${BASE_URL}/configuration/wireguard?server_id=${encodeURIComponent(
      serverId
    )}&account_id=${encodeURIComponent(accountId)}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
    }
  );

  const json = await response.json();

  if (!response.ok || json?.code !== 200) {
    throw new Error(json?.message || "Failed to load WireGuard config");
  }

  return json?.data || null;
}

export async function registerMyVpnAccount({
  username,
  password,
  planId,
  planName,
}) {
  try {
    const member = await currentMember.getMember();

    if (!member?._id || !member?.contactId) {
      return { ok: false, message: "Login required" };
    }

    const usernameValue = String(username || "").trim();
    const passwordValue = String(password || "");

    if (!usernameValue) {
      return { ok: false, message: "Username is required" };
    }

    if (!passwordValue) {
      return { ok: false, message: "Password is required" };
    }

    const memberId = String(member._id);
    const crmContactId = String(member.contactId);
    const { encryptedPassword, passwordIv } = await encryptPassword(
      passwordValue
    );

    const existing = await wixData
      .query(VPN_ACCOUNTS_COLLECTION)
      .eq("memberId", memberId)
      .eq("status", "Pending")
      .descending("_createdDate")
      .limit(1)
      .find({ suppressAuth: true });

    const baseItem = {
      crmContactId,
      memberId,
      planId: planId ? String(planId) : null,
      planName: planName ? String(planName) : null,

      pricingPlanOrderId: null,
      subscriptionId: null,

      vpnUsername: usernameValue,
      vpnPassword: encryptedPassword,
      vpnPasswordIv: passwordIv,

      vpnAccountExternalId: null,
      status: "Pending",
      apiAccountStatus: null,
      subscriptionExpiresAt: null,

      wgIp: null,
      wgPrivateKey: null,
      wgPublicKey: null,

      apiCreatedAt: null,
      apiUpdatedAt: null,
    };

    if (existing.items.length) {
      const updated = await wixData.update(
        VPN_ACCOUNTS_COLLECTION,
        {
          ...existing.items[0],
          ...baseItem,
        },
        { suppressAuth: true }
      );

      return {
        ok: true,
        message: "Pending VPN request updated successfully",
        savedItem: updated,
      };
    }

    const savedItem = await wixData.insert(VPN_ACCOUNTS_COLLECTION, baseItem, {
      suppressAuth: true,
    });

    return {
      ok: true,
      message: "Pending VPN request saved successfully",
      savedItem,
    };
  } catch (error) {
    return {
      ok: false,
      message: error?.message || "Failed to register VPN account",
    };
  }
}

export async function getVpnDashboardData(payload = {}) {
  const { serverId, accountId } = payload || {};

  try {
    const member = await currentMember.getMember();

    if (!member?._id || !member?.contactId) {
      return {
        ok: false,
        message: "Login required",
      };
    }

    const memberId = String(member._id);

    const accountRes = await wixData
      .query(VPN_ACCOUNTS_COLLECTION)
      .eq("memberId", memberId)
      .descending("_createdDate")
      .limit(1)
      .find({ suppressAuth: true });

    if (!accountRes.items.length) {
      return {
        ok: false,
        message: "No VPN account found for this member",
      };
    }

    const account = accountRes.items[0];
    const decryptedPassword = await readStoredPassword(account);

    let activeOrder = null;
    try {
      const memberOrders = await orders.listCurrentMemberOrders();
      activeOrder =
        (memberOrders || []).find(
          (order) =>
            String(order?.subscriptionId || "").trim() ===
            String(account?.subscriptionId || "").trim()
        ) || null;
    } catch (e) {
      console.log("Unable to load active pricing plan order:", e);
    }

    const subscriptionStatus = normalizeStatus(account.status);
    const expiryDate =
      account.subscriptionExpiresAt || activeOrder?.endDate || null;

    return {
      ok: true,
      data: {
        subscription: {
          status: subscriptionStatus,
          vpnStatusLabel: "VPN Status",
          username: account.vpnUsername || "-",
          expiryDate,
        },
        credentials: {
          username: account.vpnUsername || "-",
          password: decryptedPassword || "",
          lastPasswordUpdate: account.apiUpdatedAt || null,
        },
      },
    };
  } catch (error) {
    console.error("getVpnDashboardData failed:", error);
    return {
      ok: false,
      message: error?.message || "Failed to load VPN dashboard data",
    };
  }
}

export function normalizeStatus(status) {
  if (status === "Active") return "Active";
  if (status === "Expired") return "Expired";
  if (status === "Suspended") return "Suspended";
  if (status === "Pending") return "Pending";

  return "UNKNOWN";
}

export async function revealVpnPassword() {
  try {
    const member = await currentMember.getMember();

    if (!member?._id) {
      return { ok: false, message: "Login required" };
    }

    const res = await wixData
      .query(VPN_ACCOUNTS_COLLECTION)
      .eq("memberId", String(member._id))
      .descending("_createdDate")
      .limit(1)
      .find({ suppressAuth: true });

    if (!res.items.length) {
      return { ok: false, message: "No VPN account found" };
    }

    const account = res.items[0];
    const decryptedPassword = await readStoredPassword(account);

    return {
      ok: true,
      password: decryptedPassword || "",
    };
  } catch (error) {
    return {
      ok: false,
      message: error?.message || "Failed to reveal password",
    };
  }
}

export async function changeMyVpnPassword({ newPassword }) {
  try {
    console.log("[changeMyVpnPassword] start");

    const member = await currentMember.getMember();
    console.log("[changeMyVpnPassword] member:", member);

    if (!member?._id || !member?.contactId) {
      console.error("[changeMyVpnPassword] Login required");
      return {
        ok: false,
        code: 401,
        message: "Failed to change the password.",
      };
    }

    const passwordValue = String(newPassword || "").trim();

    if (!passwordValue) {
      console.error("[changeMyVpnPassword] New password is required");
      return {
        ok: false,
        code: 400,
        message: "Failed to change the password.",
      };
    }
    let orderRes;
    try {
      orderRes = await orders.listCurrentMemberOrders();

      console.log(
        "[changeMyVpnPassword] orderRes JSON:",
        JSON.stringify(orderRes, null, 2)
      );

      console.log("[changeMyVpnPassword] orderRes RAW:", orderRes);
    } catch (err) {
      console.error("[changeMyVpnPassword] listCurrentMemberOrders failed");
      console.error("[changeMyVpnPassword] error:", err);
      console.error("[changeMyVpnPassword] message:", err?.message);
      console.error("[changeMyVpnPassword] stack:", err?.stack);

      return {
        ok: false,
        code: 500,
        message: "Cannot load orders",
      };
    }

    const activeOrder = (orderRes || []).find(
      (order) => order.status === ORDER_STATUS.ACTIVE
    );
    console.log("[changeMyVpnPassword] activeOrder:", activeOrder);

    if (!activeOrder) {
      console.error("[changeMyVpnPassword] No active subscription found");
      return {
        ok: false,
        code: 404,
        message: "Failed to change the password.",
      };
    }

    const subscriptionId = String(activeOrder.subscriptionId || "");
    console.log("[changeMyVpnPassword] subscriptionId:", subscriptionId);

    if (!subscriptionId) {
      console.error("[changeMyVpnPassword] Subscription ID is missing");
      return {
        ok: false,
        code: 400,
        message: "Failed to change the password.",
      };
    }

    const existing = await wixData
      .query(VPN_ACCOUNTS_COLLECTION)
      .eq("subscriptionId", subscriptionId)
      .limit(1)
      .find({ suppressAuth: true });

    console.log("[changeMyVpnPassword] existing:", existing);

    if (!existing.items.length) {
      console.error(
        "[changeMyVpnPassword] VPN account not found for this subscription"
      );
      return {
        ok: false,
        code: 404,
        message: "Failed to change the password.",
      };
    }

    const vpnAccount = existing.items[0];
    console.log("[changeMyVpnPassword] vpnAccount before update:", vpnAccount);

    const vpnAccountExternalId = String(
      vpnAccount.vpnAccountExternalId || ""
    ).trim();

    if (!vpnAccountExternalId) {
      console.error("[changeMyVpnPassword] vpnAccountExternalId is missing");
      return {
        ok: false,
        code: 400,
        message: "Failed to change the password.",
      };
    }

    const token = await getSecret("VPN_RESELLERS_TOKEN");

    const response = await fetch(
      `${BASE_URL}/accounts/${encodeURIComponent(
        vpnAccountExternalId
      )}/change_password`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          password: passwordValue,
        }),
      }
    );

    let data = null;
    try {
      data = await response.json();
    } catch (e) {
      data = null;
    }

    console.log("[changeMyVpnPassword] api response:", data);

    const code = data?.code ?? response.status;

    if (code !== 200) {
      console.error("[changeMyVpnPassword] API change password failed:", data);

      return {
        ok: false,
        code,
        message: "Failed to change the password.",
        raw: data,
      };
    }

    const apiAccount = data?.data || {};
    const { encryptedPassword, passwordIv } = await encryptPassword(
      passwordValue
    );

    const updatedItem = {
      ...vpnAccount,
      vpnPassword: encryptedPassword,
      vpnPasswordIv: passwordIv,
      status: apiAccount.status || vpnAccount.status || null,
      subscriptionExpiresAt: apiAccount.expired_at
        ? new Date(apiAccount.expired_at)
        : vpnAccount.subscriptionExpiresAt || null,
      wgIp: apiAccount.wg_ip || vpnAccount.wgIp || null,
      wgPrivateKey:
        apiAccount.wg_private_key || vpnAccount.wgPrivateKey || null,
      wgPublicKey: apiAccount.wg_public_key || vpnAccount.wgPublicKey || null,
      apiUpdatedAt: apiAccount.updated
        ? new Date(
            String(apiAccount.updated).includes("T")
              ? apiAccount.updated
              : String(apiAccount.updated).replace(" ", "T") + "Z"
          )
        : new Date(),
      updatedAt: new Date(),
    };

    const updateRes = await wixData.update(
      VPN_ACCOUNTS_COLLECTION,
      updatedItem,
      {
        suppressAuth: true,
      }
    );

    console.log("[changeMyVpnPassword] updateRes:", updateRes);

    return {
      ok: true,
      code: 200,
      message: "Your password was changed successfully.",
      raw: data,
    };
  } catch (error) {
    console.error("[changeMyVpnPassword] error:", error);
    console.error("[changeMyVpnPassword] error message:", error?.message);
    console.error("[changeMyVpnPassword] error stack:", error?.stack);

    return {
      ok: false,
      code: 500,
      message: "Failed to change the password.",
    };
  }
}

export async function deleteMyVpnAccount() {
  try {
    console.log("[deleteMyVpnAccount] start");

    const member = await currentMember.getMember();
    console.log("[deleteMyVpnAccount] member:", member);

    if (!member?._id) {
      console.error("[deleteMyVpnAccount] no member");
      return { ok: false, code: 401, message: "Failed to delete the account." };
    }

    const memberId = String(member._id);
    console.log("[deleteMyVpnAccount] memberId:", memberId);

    const accountRes = await wixData
      .query(VPN_ACCOUNTS_COLLECTION)
      .eq("memberId", memberId)
      .descending("_createdDate")
      .limit(1)
      .find({ suppressAuth: true });

    console.log("[deleteMyVpnAccount] accountRes:", accountRes);

    if (!accountRes.items.length) {
      console.error("[deleteMyVpnAccount] no account found");
      return { ok: false, code: 404, message: "Failed to delete the account." };
    }

    const vpnAccount = accountRes.items[0];
    console.log("[deleteMyVpnAccount] vpnAccount:", vpnAccount);

    const vpnAccountExternalId = String(
      vpnAccount.vpnAccountExternalId || ""
    ).trim();
    console.log(
      "[deleteMyVpnAccount] vpnAccountExternalId:",
      vpnAccountExternalId
    );

    if (vpnAccountExternalId) {
      const deleteRes = await deleteVpnAccount({ vpnAccountExternalId });
      console.log("[deleteMyVpnAccount] deleteRes:", deleteRes);

      if (!deleteRes.ok) {
        console.error("[deleteMyVpnAccount] delete api failed");
        return {
          ok: false,
          code: deleteRes.code || 500,
          message: "Failed to delete the account.",
        };
      }
    } else {
      console.log(
        "[deleteMyVpnAccount] no vpnAccountExternalId (pending account), skip API delete"
      );
    }

    const removeRes = await wixData.remove(
      VPN_ACCOUNTS_COLLECTION,
      vpnAccount._id,
      {
        suppressAuth: true,
      }
    );
    console.log("[deleteMyVpnAccount] removeRes:", removeRes);

    return {
      ok: true,
      code: 200,
      message: "Your account was deleted successfully.",
    };
  } catch (error) {
    console.error("[deleteMyVpnAccount] error:", error);
    console.error("[deleteMyVpnAccount] message:", error?.message);
    console.error("[deleteMyVpnAccount] stack:", error?.stack);

    return {
      ok: false,
      code: 500,
      message: "Failed to delete the account.",
    };
  }
}

export const saveVpnDraft = webMethod(
  Permissions.SiteMember,
  async (payload) => {
    const now = new Date();

    const existing = await wixData
      .query("VpnSignupDrafts")
      .eq("memberId", payload.memberId)
      .eq("planId", payload.planId)
      .eq("status", "Pending")
      .descending("createdAt")
      .limit(1)
      .find({ suppressAuth: true });

    if (existing.items.length > 0) {
      const item = existing.items[0];
      item.planName = payload.planName;
      item.vpnUsername = payload.vpnUsername;
      item.vpnPassword = payload.vpnPassword || "";
      item.updatedAt = now;
      return wixData.update("VpnSignupDrafts", item);
    }

    return wixData.insert("VpnSignupDrafts", {
      memberId: payload.memberId,
      planId: payload.planId,
      planName: payload.planName,
      vpnUsername: payload.vpnUsername,
      vpnPassword: payload.vpnPassword || "",
      status: "Pending",
      paymentStatus: "unpaid",
      active: false,
      vpnCreated: false,
      createdAt: now,
      updatedAt: now,
    });
  }
);

function toValidDateOrNull(value) {
  if (!value) return null;

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function getDeleteReferenceDate(item) {
  return (
    toValidDateOrNull(item?.suspendedAt) ||
    toValidDateOrNull(item?.subscriptionExpiresAt) ||
    toValidDateOrNull(item?.apiUpdatedAt) ||
    null
  );
}

function shouldDeleteAfter30Days(item, now = new Date()) {
  const referenceDate = getDeleteReferenceDate(item);
  if (!referenceDate) return false;

  return now.getTime() - referenceDate.getTime() >= THIRTY_DAYS_MS;
}

export async function deleteExpiredVpnAccountsJob() {
  try {
    const now = new Date();

    const res = await wixData
      .query(VPN_ACCOUNTS_COLLECTION)
      .hasSome("status", ["Suspended", "Expired"])
      .find({ suppressAuth: true });

    let deletedCount = 0;
    let skippedCount = 0;
    let failedCount = 0;

    for (const item of res.items) {
      try {
        if (!shouldDeleteAfter30Days(item, now)) {
          skippedCount += 1;
          continue;
        }

        const vpnAccountExternalId = String(
          item?.vpnAccountExternalId || ""
        ).trim();

        if (vpnAccountExternalId) {
          const deleteRes = await deleteVpnAccount({ vpnAccountExternalId });

          if (!deleteRes?.ok) {
            throw new Error(
              deleteRes?.message || "Failed to delete VPN account from API"
            );
          }
        }

        await wixData.remove(VPN_ACCOUNTS_COLLECTION, item._id, {
          suppressAuth: true,
        });

        deletedCount += 1;
      } catch (error) {
        failedCount += 1;
        console.error(
          "[deleteExpiredVpnAccountsJob] failed for item:",
          item?._id,
          error
        );
      }
    }

    return {
      ok: true,
      message: "Delete expired VPN accounts job completed",
      deletedCount,
      skippedCount,
      failedCount,
      total: res.items.length,
    };
  } catch (error) {
    console.error("[deleteExpiredVpnAccountsJob] fatal error:", error);
    return {
      ok: false,
      message: error?.message || "Delete expired VPN accounts job failed",
    };
  }
}
