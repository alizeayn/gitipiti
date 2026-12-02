import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Gitipiti — GitHub intelligence",
    short_name: "Gitipiti",
    description: "A personal GitHub discovery, intelligence, and project chat workbench.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    display_override: ["fullscreen", "standalone", "minimal-ui"],
    background_color: "#f6f8fa",
    theme_color: "#1f2328",
    orientation: "any",
    lang: "en",
    dir: "ltr",
    categories: ["developer tools", "productivity"],
    prefer_related_applications: false,
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Discover", short_name: "Discover", url: "/", description: "Browse fresh GitHub repositories" },
      { name: "Chat", short_name: "Chat", url: "/chat", description: "Open project chat" },
    ],
  };
}
