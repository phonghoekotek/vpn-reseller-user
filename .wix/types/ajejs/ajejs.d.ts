/// <reference path="../masterPage/masterPage.d.ts" />
type PageElementsMap = MasterPageElementsMap & {
	"#page1": $w.Page;
	"#lightbox1": $w.HiddenCollapsedElement;
	"#closeIcon": $w.Button;
	"#newPasswordInput": $w.TextInput;
	"#confirmPasswordInput": $w.TextInput;
	"#text4": $w.Text;
	"#showPasswordCheckbox": $w.Checkbox;
	"#changePasswordBtn": $w.Button;
	"#errorText": $w.Text;
	"#successText": $w.Text;
	"#box3": $w.Box;
	"#box4": $w.Box;
}