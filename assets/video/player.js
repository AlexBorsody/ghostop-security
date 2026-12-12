(() => {
  const launch = document.querySelector('.watch-link');
  const player = document.querySelector('dialog.watch-player');
  const video = player?.querySelector('video');
  if (!launch || !video || !player.showModal || !video.canPlayType('video/mp4')) return;

  function openVideo(play) {
    if (!player.open) player.showModal();
    if (play) video.play().catch(() => { /* Native playback controls remain available. */ });
  }

  launch.setAttribute('aria-haspopup', 'dialog');
  launch.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return;
    event.preventDefault();
    openVideo(true);
  });
  player.querySelector('.watch-close').addEventListener('click', () => player.close());
  player.addEventListener('click', event => {
    if (event.target === player) player.close();
  });
  player.addEventListener('close', () => {
    video.pause();
    if (video.readyState) video.currentTime = 0;
    if (location.hash === '#watch') {
      history.replaceState(history.state, '', location.pathname + location.search);
    }
  });
  window.addEventListener('pagehide', () => video.pause());
  window.addEventListener('hashchange', () => {
    if (location.hash === '#watch') openVideo(false);
    else if (player.open) player.close();
  });
  if (location.hash === '#watch') openVideo(false);
})();
