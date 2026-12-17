import { useEffect, useState } from "react";

export type GrokTheme = {
  text: {
    primary: string;
    secondary: string;
    success: string;
    danger: string;
    onPrimary: string;
  };
  bg: { base: string; subtle: string };
  border: { default: string };
  fill: { primary: string; secondary: string };
};

const lightTheme: GrokTheme = {
  text: {
    primary: "#1c1915",
    secondary: "#5e564b",
    success: "#146c2e",
    danger: "#b42318",
    onPrimary: "#fffdf8",
  },
  bg: { base: "#f4efe6", subtle: "#fffdf8" },
  border: { default: "#e2d8c8" },
  fill: { primary: "#1b5e3a", secondary: "#efe6d6" },
};

const darkTheme: GrokTheme = {
  text: {
    primary: "#f6f1e7",
    secondary: "#cbbfa8",
    success: "#86efac",
    danger: "#ff8a80",
    onPrimary: "#fffdf8",
  },
  bg: { base: "#121816", subtle: "#1c2620" },
  border: { default: "#3a4a40" },
  fill: { primary: "#2a8a58", secondary: "#2a3830" },
};

function prefersDark(): boolean {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/** Light or dark palette that follows the system color scheme. */
export function useGrokTheme(): GrokTheme {
  const [dark, setDark] = useState(prefersDark);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => setDark(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  const theme = dark ? darkTheme : lightTheme;
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--bg", theme.bg.base);
    root.style.setProperty("--panel", theme.bg.subtle);
    root.style.setProperty("--ink", theme.text.primary);
    root.style.setProperty("--sub", theme.text.secondary);
    root.style.setProperty("--border", theme.border.default);
    root.style.setProperty("--fill", theme.fill.primary);
    root.style.colorScheme = dark ? "dark" : "light";
    document.body.style.background = theme.bg.base;
    document.body.style.color = theme.text.primary;
  }, [theme, dark]);

  return theme;
}
