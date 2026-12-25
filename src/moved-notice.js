// The app's previous address still works, but browser storage does not follow to the new one.

/** Where this sheet lives at the new address, or null when the page is not at the old one. */
export function movedTo(href, { canonicalOrigin, recoveryOrigin }) {
  const here = new URL(href), old = new URL(recoveryOrigin), target = new URL(canonicalOrigin);
  if (old.href === target.href || here.origin !== old.origin || !here.pathname.startsWith(old.pathname)) return null;
  target.search = here.search;
  target.hash = here.hash;
  return target.href;
}

/** Fills the kit's notice area at the old address; elsewhere it stays empty. */
export function showMovedNotice(slot, config) {
  if (!movedTo(location.href, config)) return;
  const text = document.createElement("p"), link = document.createElement("a");
  text.className = "moved-notice";
  link.textContent = `Open this sheet at ${new URL(config.canonicalOrigin).host}`;
  // The address changes with every edit, so read it when the link is used.
  const update = () => (link.href = movedTo(location.href, config));
  for (const event of ["pointerenter", "focus", "click"]) link.addEventListener(event, update);
  update();
  text.append(
    `${config.name} has moved. Drafts and library documents saved at this address stay in this browser and do not move with you: open each one, then keep it with Share or More → Download. `,
    link,
  );
  slot.append(text);
}
