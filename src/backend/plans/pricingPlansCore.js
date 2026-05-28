import wixPricingPlansBackend from "wix-pricing-plans-backend";

function buildValidTextFromPricing(pricing) {
  try {
    const single = pricing?.singlePaymentForDuration;
    const sub = pricing?.subscription?.cycleDuration;
    const duration = single || sub;

    if (!duration?.count || !duration?.unit) return "";

    const count = Number(duration.count);
    const unitKey = String(duration.unit).toUpperCase();

    const unitMap = {
      DAY: count > 1 ? "days" : "day",
      WEEK: count > 1 ? "weeks" : "week",
      MONTH: count > 1 ? "months" : "month",
      YEAR: count > 1 ? "years" : "year",
    };

    const unit = unitMap[unitKey] || unitKey.toLowerCase();
    return `Valid for ${count} ${unit}`;
  } catch (e) {
    console.log("[pricingPlans.js] buildValidTextFromPricing failed:", e);
    return "";
  }
}

function normalizeBenefits(plan) {
  try {
    if (Array.isArray(plan?.perks)) {
      return plan.perks.map((item) => String(item || "").trim()).filter(Boolean);
    }

    if (Array.isArray(plan?.benefits)) {
      return plan.benefits.map((item) => String(item || "").trim()).filter(Boolean);
    }

    if (typeof plan?.benefits === "string") {
      return plan.benefits
        .split(/\r?\n|,/)
        .map((item) => item.trim())
        .filter(Boolean);
    }

    return [];
  } catch (e) {
    console.log("[pricingPlans.js] normalizeBenefits failed:", e);
    return [];
  }
}

function getPlanPriceValue(plan) {
  try {
    return Number(
      plan?.pricing?.price?.value ??
      plan?.price?.value ??
      plan?.price ??
      0
    );
  } catch (e) {
    console.log("[pricingPlans.js] getPlanPriceValue failed:", e);
    return 0;
  }
}

function getPlanCurrency(plan) {
  try {
    return (
      plan?.pricing?.price?.currency ||
      plan?.price?.currency ||
      plan?.currency ||
      "USD"
    );
  } catch (e) {
    console.log("[pricingPlans.js] getPlanCurrency failed:", e);
    return "USD";
  }
}

function getPlanImage(plan) {
  try {
    const rawCoverImage = plan?.clientData?.coverImage;
    if (!rawCoverImage) return "";

    const parsed =
      typeof rawCoverImage === "string"
        ? JSON.parse(rawCoverImage)
        : rawCoverImage;

    const uri = parsed?.uri;
    if (!uri) return "";

    return `https://static.wixstatic.com/media/${uri}`;
  } catch (error) {
    console.log("[pricingPlans.js] getPlanImage failed:", error);
    return "";
  }
}

function normalizePlan(plan) {
  try {
    const priceValue = getPlanPriceValue(plan);

    return {
      _id: plan._id || plan.id,
      planId: plan._id || plan.id,
      name: plan.name || "",
      tagline: plan.description || plan.tagline || "",
      priceText: String(priceValue),
      priceValue,
      currency: getPlanCurrency(plan),
      validText: buildValidTextFromPricing(plan?.pricing),
      benefits: normalizeBenefits(plan),
      image: getPlanImage(plan),
    };
  } catch (e) {
    console.log("[pricingPlans.js] normalizePlan failed:", e, plan);
    return {
      _id: plan?._id || plan?.id || "",
      planId: plan?._id || plan?.id || "",
      name: plan?.name || "",
      tagline: "",
      priceText: "0",
      priceValue: 0,
      currency: "USD",
      validText: "",
      benefits: [],
      image: "",
    };
  }
}

export async function getPublicPricingPlansCore(debugPayload = null) {
  console.log("[pricingPlans.js] called with:", debugPayload);

  try {
    const queryBuilder = await wixPricingPlansBackend.queryPublicPlans();
    console.log("[pricingPlans.js] queryBuilder ok");

    const result = await queryBuilder.find();
    console.log("[pricingPlans.js] find ok");

    const rawPlans = result?.items || [];
    console.log("[pricingPlans.js] rawPlans length:", rawPlans.length);

    const normalizedPlans = rawPlans
      .map(normalizePlan)
      .sort((a, b) => Number(a.priceValue || 0) - Number(b.priceValue || 0));

    return {
      ok: true,
      debugPayload,
      rawPlans,
      normalizedPlans,
    };
  } catch (error) {
    console.error("[pricingPlans.js] getPublicPricingPlansCore failed:", error);

    return {
      ok: false,
      debugPayload,
      rawPlans: [],
      normalizedPlans: [],
      message: error?.message || "Failed to load pricing plans.",
    };
  }
}