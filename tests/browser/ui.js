export async function openMore(page){if(!await page.locator('#fk-more-drawer').isVisible())await page.click('#more-toggle');}
export async function closeMore(page){if(await page.locator("#fk-more-drawer").isVisible())await page.click("#fk-more-drawer .fk-close");}
/**
 * Opens a sheet in a freshly loaded page. Two sheet links differ only in their fragment,
 * so a plain goto() would keep the page, its open dialogs and the last sheet's status.
 */
export async function openSheet(page,url){await page.goto("about:blank");return page.goto(url);}
