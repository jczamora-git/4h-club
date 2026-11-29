"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export interface MapMarkerItem {
  id: number;
  slug: string;
  title: string;
  subtitle: string;
  lat: number;
  lng: number;
  href: string;
}

export function LeafletMap({
  markers,
  selectedId,
  onSelect,
}: {
  markers: MapMarkerItem[];
  selectedId?: number | null;
  onSelect?: (id: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [13.4117, 121.1803], // Calapan City, Oriental Mindoro default
      zoom: 12,
      scrollWheelZoom: false,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 18,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    if (markers.length === 0) return;

    const bounds: L.LatLngTuple[] = [];
    for (const item of markers) {
      const isSelected = selectedId === item.id;
      const marker = L.circleMarker([item.lat, item.lng], {
        radius: isSelected ? 9 : 7,
        color: "#18382B",
        weight: 2,
        fillColor: isSelected ? "#BD9455" : "#18382B",
        fillOpacity: 0.85,
      });

      marker.bindPopup(
        `<div style="font-family:sans-serif;min-width:160px;">
          <strong style="color:#18382B;font-size:13px;">${item.title}</strong>
          <div style="color:#738269;font-size:11px;margin-top:2px;">${item.subtitle}</div>
          <a href="${item.href}" style="display:inline-block;margin-top:6px;color:#18382B;font-size:12px;font-weight:600;text-decoration:underline;">View details</a>
        </div>`
      );

      marker.on("click", () => {
        onSelect?.(item.id);
      });

      marker.addTo(group);
      bounds.push([item.lat, item.lng]);
    }

    if (bounds.length === 1) {
      map.setView(bounds[0], 11);
    } else if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 12 });
    }
  }, [markers, selectedId, onSelect]);

  return (
    <div
      ref={containerRef}
      className="h-full min-h-[380px] w-full rounded-sm border border-[#18382B]/15 bg-[#E9E9E1]"
      aria-label="Interactive geographic map"
    />
  );
}
