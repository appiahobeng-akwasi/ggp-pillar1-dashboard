// Full screen for a file preview (decision 195, src/components/FilePreview.astro). The button is
// shown only where the browser can put an element on the whole screen; elsewhere "Open in a new
// tab" does the job. The preview's own style swaps the button's words, and Esc leaves full screen
// as it always does, so the script keeps no state.
if (document.fullscreenEnabled) {
  for (const box of document.querySelectorAll<HTMLElement>('[data-fullscreen]')) {
    const button = box.querySelector<HTMLButtonElement>('[data-fullscreen-toggle]');
    if (!button) continue;
    button.hidden = false;
    button.addEventListener('click', () => {
      if (document.fullscreenElement === box) void document.exitFullscreen();
      else box.requestFullscreen().catch(() => undefined);
    });
  }
}
