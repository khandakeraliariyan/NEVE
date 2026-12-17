"use client";

import { useEffect } from "react";
import { CircleMarker, MapContainer, TileLayer, useMap, useMapEvents } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { DHAKA } from "../lib/geo";

function ClickHandler({ onPick }) {
    useMapEvents({
        click: (event) => onPick({ latitude: Number(event.latlng.lat.toFixed(6)), longitude: Number(event.latlng.lng.toFixed(6)) }),
    });
    return null;
}

// Moves the map to the pin whenever focusKey changes, e.g. after an address search.
// A pin placed by clicking leaves the view where it is.
function FlyToPin({ position, focusKey, zoom }) {
    const map = useMap();
    useEffect(() => {
        if (!focusKey || !position) return;
        map.flyTo(position, zoom, { duration: 0.8 });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [focusKey]);
    return null;
}

// value: { latitude, longitude } | null
// focusKey: change it to fly the map to value; focusZoom: the zoom to fly to.
export default function PinPicker({ value, onChange, className = "h-72", focusKey = 0, focusZoom = 15 }) {
    const position = value ? [value.latitude, value.longitude] : null;
    return (
        <div className={`overflow-hidden rounded-2xl border border-line ${className}`}>
            <MapContainer center={position ?? DHAKA} zoom={position ? 15 : 12} scrollWheelZoom={false} className="h-full w-full">
                <TileLayer
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
                <ClickHandler onPick={onChange} />
                <FlyToPin position={position} focusKey={focusKey} zoom={focusZoom} />
                {position && <CircleMarker center={position} radius={10} pathOptions={{ color: "#fff", weight: 2, fillColor: "#222222", fillOpacity: 1 }} />}
            </MapContainer>
        </div>
    );
}
