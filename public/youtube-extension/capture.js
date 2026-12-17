(() => {
  const clean = value => String(value || '').replace(/\s+/g, ' ').trim().slice(0, 500);
  function read(document, href) {
    const url = new URL(href);
    const source = url.hostname === 'music.youtube.com' ? 'youtube-music' : 'youtube';
    const playerLink = document.querySelector('#movie_player .ytp-title-link')?.href || document.querySelector('ytmusic-player-bar a[href*="watch?v="]')?.href;
    const playerUrl = playerLink ? new URL(playerLink, href) : url;
    const videoId = playerUrl.searchParams.get('v') || url.searchParams.get('v') || url.pathname.match(/^\/shorts\/([A-Za-z0-9_-]{11})/)?.[1] || '';
    const video = document.querySelector('video.html5-main-video') || document.querySelector('video');
    if (!video || !/^[A-Za-z0-9_-]{11}$/.test(videoId)) return { source, ended: true };
    let title, artist, cover;
    if (source === 'youtube-music') {
      const bar = document.querySelector('ytmusic-player-bar');
      title = clean(bar?.querySelector('.title')?.textContent);
      artist = clean(bar?.querySelector('.byline a')?.textContent || bar?.querySelector('.byline')?.textContent);
      cover = bar?.querySelector('img')?.src;
    } else {
      title = clean(document.querySelector('ytd-watch-metadata h1')?.textContent || document.querySelector('meta[name="title"]')?.content);
      artist = clean(document.querySelector('ytd-watch-metadata #owner #channel-name a')?.textContent || document.querySelector('#owner #channel-name')?.textContent);
    }
    if (!title) title = clean(document.title.replace(/\s*[-–]\s*YouTube(?: Music)?\s*$/, ''));
    return { source, videoId, title, artist, cover: cover || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      isPlaying: !video.paused && !video.ended, ended: video.ended,
      ad: !!document.querySelector('#movie_player.ad-showing, .html5-video-player.ad-showing'),
      duration: Number.isFinite(video.duration) ? video.duration * 1000 : 0,
      progress: Number.isFinite(video.currentTime) ? video.currentTime * 1000 : 0 };
  }
  globalThis.IslandYouTubeCapture = { read };
})();
