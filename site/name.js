// The name of your website. Change the text between the quotes, save, and upload this file again.
const SITE_NAME = "Near Miss Arcade";

document.title = SITE_NAME + ": free 3D browser games";
for (const spot of document.querySelectorAll("[data-name]")) spot.textContent = SITE_NAME;
