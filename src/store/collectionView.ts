import type { CollectionItem } from "#/services/discogs";

// Helpers de derivação sobre um item da coleção.
export const artistOf = (i: CollectionItem) =>
	i.basic_information.artists
		.map((a) => a.name.replace(/\s\(\d+\)$/, ""))
		.join(", ");
export const labelOf = (i: CollectionItem) =>
	i.basic_information.labels?.[0]?.name ?? "";
export const decadeOf = (i: CollectionItem) =>
	i.basic_information.year
		? `${Math.floor(i.basic_information.year / 10) * 10}s`
		: "";
export const formatOf = (i: CollectionItem) =>
	i.basic_information.formats?.[0]?.name ?? "";
