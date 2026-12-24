"use client";

import { useEffect } from "react";
import L from "leaflet";
import { useMap } from "react-leaflet";
import { setWorkerUrl } from "maplibre-gl";
import { maplibreGL } from "@maplibre/maplibre-gl-leaflet";
import "maplibre-gl/dist/maplibre-gl.css";
import { MAP_STYLE_URL, prepareMapStyle } from "../lib/mapStyle";

// MapLibre draws tiles in a web worker that it loads from its own file. The bundler copies
// that file from the installed package, so the worker always matches the library's version.
setWorkerUrl(new URL("../../node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);

let stylePromise;
let webgl;

function loadEnglishStyle() {
    stylePromise ??= fetch(MAP_STYLE_URL)
        .then((response) => {
            if (!response.ok) throw new Error(`Map style request failed (${response.status})`);
            return response.json();
        })
        .then(prepareMapStyle)
        .catch((error) => {
            stylePromise = undefined; // try again on the next map
            throw error;
        });
    return stylePromise;
}

function webglAvailable() {
    if (webgl === undefined) {
        try {
            const gl = document.createElement("canvas").getContext("webgl2") ?? document.createElement("canvas").getContext("webgl");
            webgl = Boolean(gl);
            gl?.getExtension("WEBGL_lose_context")?.loseContext();
        } catch {
            webgl = false;
        }
    }
    return webgl;
}

// The base map, with every place name in English. Leaflet still handles markers, popups and
// clicks; MapLibre only draws the map underneath them.
export default function EnglishBaseMap() {
    const map = useMap();

    useEffect(() => {
        let layer;
        let cancelled = false;
        const show = (next) => {
            if (!cancelled) layer = next.addTo(map);
        };
        // Without WebGL, or when OpenFreeMap can't be reached, plain OpenStreetMap tiles keep
        // the map working, though their labels are in the local language.
        const showFallback = () =>
            show(
                L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
                    maxZoom: 19,
                    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
                })
            );

        if (webglAvailable()) loadEnglishStyle().then((style) => show(maplibreGL({ style })), showFallback);
        else showFallback();

        return () => {
            cancelled = true;
            layer?.remove();
        };
    }, [map]);

    return null;
}
