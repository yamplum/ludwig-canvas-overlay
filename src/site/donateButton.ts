import { DONATE_LINK_SELECTOR } from "./dom";

const BUTTON_ID = "ludwig-donate-button";

const STYLE = `
#${BUTTON_ID} {
    position: fixed !important;
    left: 12px !important;
    bottom: 12px !important;
    right: auto !important;
    top: auto !important;
    z-index: 2147483647 !important;

    padding: 7px 11px !important;
    border: 1px solid rgba(255, 255, 255, 0.25) !important;
    border-radius: 7px !important;
    background: rgba(35, 35, 35, 0.9) !important;
    color: rgba(255, 255, 255, 0.8) !important;

    font-size: 11px !important;
    font-weight: 600 !important;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35) !important;

    opacity: 0.85;
    transform: none !important;
    transition: opacity 150ms ease, background 150ms ease,
        color 150ms ease !important;
}

#${BUTTON_ID}:hover {
    opacity: 1;
    background: #3b3b3b !important;
    color: white !important;
}
`;

/**
 * Moves the site's donate link into a small fixed button in the bottom-left
 * corner, out of the way of the overlay panel. Returns a cleanup function
 * (which leaves the link where it is but removes the styling).
 */
export function relocateDonateButton(): () => void {
    const style = document.createElement("style");
    style.textContent = STYLE;
    document.head.appendChild(style);

    function update() {
        const button = document.querySelector<HTMLAnchorElement>(
            DONATE_LINK_SELECTOR,
        );
        if (!button) return;

        if (button.parentElement !== document.body) {
            document.body.appendChild(button);
        }

        button.id = BUTTON_ID;
    }

    update();

    const observer = new MutationObserver(update);
    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
        observer.disconnect();
        style.remove();
    };
}
