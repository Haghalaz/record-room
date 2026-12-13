import { Monitor, Moon, Sun } from "lucide-react";
import { setTheme, type ThemePreference, useTheme } from "#/store/theme";

const OPTIONS: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
	{ value: "light", label: "Tema claro", icon: Sun },
	{ value: "system", label: "Tema do sistema", icon: Monitor },
	{ value: "dark", label: "Tema escuro", icon: Moon },
];

export function ThemeToggle() {
	const current = useTheme();
	return (
		<fieldset className="m-0 min-w-0 flex items-center rounded-full border border-line p-0.5">
			<legend className="sr-only">Tema</legend>
			{OPTIONS.map(({ value, label, icon: Icon }) => (
				<button
					key={value}
					type="button"
					aria-pressed={current === value}
					aria-label={label}
					title={label}
					onClick={() => setTheme(value)}
					className={`rounded-full p-1.5 transition-colors ${
						current === value
							? "bg-elevated text-fg"
							: "text-fg-3 hover:text-fg"
					}`}
				>
					<Icon className="h-3.5 w-3.5" />
				</button>
			))}
		</fieldset>
	);
}
