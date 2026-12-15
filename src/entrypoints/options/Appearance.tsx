import { useEffect, useState } from 'react';
import {
  THEMES,
  loadSettings,
  updateSettings,
  watchSettings,
  type Theme,
} from '../../storage/settings.ts';

const THEME_LABELS: Record<Theme, string> = {
  system: 'System',
  light: 'Light',
  dark: 'Dark',
};

/** The theme choice. It saves and applies as soon as it changes. */
export function Appearance() {
  const [theme, setTheme] = useState<Theme | null>(null);

  useEffect(() => {
    void loadSettings().then((s) => {
      setTheme(s.appearance.theme);
    });
    return watchSettings((s) => {
      setTheme(s.appearance.theme);
    });
  }, []);

  if (!theme) return null;

  return (
    <fieldset className="choices">
      <legend>Theme</legend>
      {THEMES.map((option) => (
        <label key={option} className="check">
          <input
            type="radio"
            name="theme"
            value={option}
            checked={theme === option}
            onChange={() => {
              setTheme(option);
              void updateSettings({ appearance: { theme: option } });
            }}
          />
          <span>{THEME_LABELS[option]}</span>
        </label>
      ))}
    </fieldset>
  );
}
