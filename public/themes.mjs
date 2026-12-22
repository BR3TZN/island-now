export const THEME_IDS = Object.freeze(['island', 'studio', 'compact', 'cyberpunk', 'forza', 'linamp', 'warcraft', 'bar', 'dynamic', 'note', 'cards', 'window', 'custom']);
export const THEME_ACCENTS = Object.freeze({ island: '#1ed760', studio: '#1ed760', compact: '#1ed760', cyberpunk: '#fcee0a', forza: '#fff200', linamp: '#00ff00', warcraft: '#ffcc43', bar: '#f096ba', dynamic: '#c4bfd8', note: '#365575', cards: '#f4996d', window: '#36c6b3', custom: '#c5b6ff' });
export const MOTION_IDS = Object.freeze(['fade', 'left', 'right', 'top', 'bottom', 'scale', 'none']);
export const TRACK_TRANSITIONS = Object.freeze(['fade', 'slide', 'none']);
export const PROGRESS_SHAPES = Object.freeze(['straight', 'wave', 'zigzag', 'dots', 'steps']);
export function themeFrameSize(settings = {}) {
  if (settings.theme === 'custom') {
    const width = Math.min(1920, Math.max(160, Number(settings.customWidget?.width) || 800));
    const height = Math.min(1080, Math.max(80, Number(settings.customWidget?.height) || 200));
    return { width, height, obsWidth: width, obsHeight: height };
  }
  const width = Math.max(320, Math.min(720, Number(settings.width) || 600));
  const height = settings.theme === 'note' ? Math.round(width * .88) + 60 : settings.theme === 'forza' ? 380 : settings.theme === 'linamp' ? Math.ceil(width * 116 / 275) + 60 : settings.theme === 'window' ? 310 : settings.theme === 'compact' ? 175 : 210;
  return { width: width + 56, height, obsWidth: 800, obsHeight: Math.max(400, Math.ceil(height / 100) * 100) };
}
