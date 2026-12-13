import { createFileRoute } from "@tanstack/react-router";
import { StatisticsPage } from "#/components/statistics/StatisticsPage";

export const Route = createFileRoute("/statistics")({
	component: StatisticsPage,
});
