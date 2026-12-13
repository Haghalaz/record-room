import { Link, useNavigate } from "@tanstack/react-router";
import { BarChart3, Library, LogOut } from "lucide-react";
import { logout } from "#/services/auth";
import { clearArtwork } from "#/store/artwork";
import { resetCollection } from "#/store/collection";
import { ThemeToggle } from "./ThemeToggle";

const NAV = [
	{ to: "/", label: "Coleção", icon: Library },
	{ to: "/statistics", label: "Estatísticas", icon: BarChart3 },
] as const;

const link =
	"inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[0.8125rem] text-fg-3 transition-colors hover:text-fg";

export function Header() {
	const navigate = useNavigate();
	return (
		<header className="sticky top-0 z-30 flex h-14 items-center gap-4 px-4 md:px-6">
			<Link
				to="/"
				aria-label="RECORD ROOM"
				className="font-serif text-[0.9rem] font-bold tracking-[0.24em] text-fg"
			>
				RECORD ROOM
			</Link>

			<nav aria-label="Principal" className="ml-auto flex items-center gap-0.5">
				{NAV.map(({ to, label, icon: Icon }) => (
					<Link
						key={to}
						to={to}
						title={label}
						activeOptions={{ exact: to === "/" }}
						className={link}
						activeProps={{ className: `${link} !text-fg bg-hover/60` }}
					>
						<Icon className="h-[17px] w-[17px]" />
						<span className="hidden sm:inline">{label}</span>
					</Link>
				))}
			</nav>
			<ThemeToggle />
			<button
				type="button"
				title="Sair do Discogs"
				aria-label="Sair do Discogs"
				onClick={() => {
					logout();
					resetCollection();
					clearArtwork();
					navigate({ to: "/" });
				}}
				className="-ml-2 rounded-full p-2 text-fg-3 transition-colors hover:text-fg"
			>
				<LogOut className="h-[17px] w-[17px]" />
			</button>
		</header>
	);
}
