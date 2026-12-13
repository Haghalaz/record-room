import { useSyncExternalStore } from "react";

export type ThemePreference = "light" | "dark" | "system";
const KEY = "recordroom.theme";
const listeners = new Set<() => void>();

const read = (): ThemePreference => {
	const v = localStorage.getItem(KEY);
	return v === "light" || v === "dark" ? v : "system";
};

let preference = read();
const mq = window.matchMedia("(prefers-color-scheme: dark)");

function apply() {
	const dark = preference === "dark" || (preference === "system" && mq.matches);
	document.documentElement.dataset.theme = dark ? "dark" : "light";
}

mq.addEventListener("change", () => {
	if (preference === "system") apply();
});

export function setTheme(next: ThemePreference) {
	preference = next;
	if (next === "system") localStorage.removeItem(KEY);
	else localStorage.setItem(KEY, next);
	apply();
	for (const l of listeners) l();
}

export function useTheme() {
	return useSyncExternalStore(
		(l) => {
			listeners.add(l);
			return () => listeners.delete(l);
		},
		() => preference,
	);
}
