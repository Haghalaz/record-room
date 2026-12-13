import { createFileRoute } from "@tanstack/react-router";
import { CollectionPage } from "#/components/collection/CollectionPage";

export const Route = createFileRoute("/")({ component: CollectionPage });
