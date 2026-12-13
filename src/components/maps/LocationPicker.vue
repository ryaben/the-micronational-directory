<script setup>
import { MapboxMap, MapboxMarker, MapboxNavigationControl } from '@studiometa/vue-mapbox-gl';
import mapboxgl from 'mapbox-gl';
import MapboxGeocoder from '@mapbox/mapbox-gl-geocoder';
import 'mapbox-gl/dist/mapbox-gl.css';
import '@mapbox/mapbox-gl-geocoder/dist/mapbox-gl-geocoder.css';
import { hasMapCoordinates } from '../../utils/geography.mjs'

const mapboxToken = import.meta.env.VITE_MAPBOX_TOKEN;

defineProps({
    visible: {
        type: Boolean,
        required: false,
        default: false
    },
    width: {
        type: String,
        required: true,
        default: '100%'
    },
    height: {
        type: String,
        required: true,
        default: '200px'
    },
    mode: {
        type: String,
        require: true,
        default: 'picker'
    },
    collection: {
        type: Array,
        require: false,
        default: []
    },
    initialPosition: {
        type: Array,
        required: false,
        default: () => [0, 0]
    }
});
</script>

<template>
    <div class="mapbox-container" :style="visible ? 'display: none;' : 'display: flex;'">
        <MapboxMap :style="{ 'height': height, 'width': width }" :access-token="mapboxToken" ref="mapbox"
            map-style="mapbox://styles/ramayaben/clldsj3t701e101mf8buwfsad" projection="globe"
            @mb-created="initializeMap">
            <MapboxMarker v-if="mode === 'picker'" id="mapboxMarker" :lng-lat="markerPosition" popup draggable
                @mb-dragend="updatePosition">
                <template v-slot:popup>
                    <p style="color: black; font-size: 12px; text-align: center;">
                        {{ $t('locationPicker.micronationLocation') }}
                    </p>
                </template>
            </MapboxMarker>

            <MapboxNavigationControl position="bottom-right" />
        </MapboxMap>
    </div>
    <div v-if="mode === 'picker'" class="location-coordinates">
        <label>
            {{ $t('locationPicker.longitude') }}
            <input type="number" step="any" :value="coordinateInputs.longitude" @input="updateCoordinate('longitude', $event.target.value)">
        </label>
        <label>
            {{ $t('locationPicker.latitude') }}
            <input type="number" step="any" :value="coordinateInputs.latitude" @input="updateCoordinate('latitude', $event.target.value)">
        </label>
    </div>
</template>

<script>
class FullscreenControl {
    onAdd(map) {
        this._map = map;
        this._container = document.createElement('div');
        this._container.className = 'mapboxgl-ctrl mapboxgl-ctrl-group';
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'mapboxgl-ctrl-icon mapbox-gl-fullscreen';
        button.setAttribute('aria-label', 'Toggle fullscreen');
        button.title = 'Toggle fullscreen';
        button.innerHTML = '<span aria-hidden="true"></span>';
        button.addEventListener('click', () => this._toggle());
        this._container.appendChild(button);
        return this._container;
    }
    _toggle() {
        if (document.fullscreenElement) {
            document.exitFullscreen();
        } else {
            this._map.getContainer()?.requestFullscreen?.();
        }
    }
    onRemove() {
        this._container?.remove();
        this._container = null;
    }
}

export default {
    name: 'LocationPicker',
    data() {
        return {
            map: null,
            layerOptions: {},
            markerPosition: [...this.initialPosition],
            coordinateInputs: {
                longitude: String(this.initialPosition[0] ?? 0),
                latitude: String(this.initialPosition[1] ?? 0)
            }
        };
    },
    watch: {
        collection() {
            this.map?.getSource('micronations')?.setData(this.locationFeatures());
        },
        initialPosition(position) {
            if (Array.isArray(position) && position.length === 2) {
                this.markerPosition = [...position];
                this.coordinateInputs = { longitude: String(position[0]), latitude: String(position[1]) };
            }
        }
    },
    methods: {
        initializeMap(mapboxInstance) {
            this.map = mapboxInstance;
            const hasInitialLocation = hasMapCoordinates(
                Number(this.initialPosition[1]),
                Number(this.initialPosition[0])
            );
            if (this.mode === 'picker' && hasInitialLocation) {
                mapboxInstance.setCenter(this.markerPosition);
                mapboxInstance.setZoom(4);
            }
            if (this.mode === 'locationMap') {
                mapboxInstance.addControl(new FullscreenControl(), 'top-right');
                const addLocationLayers = () => this.addLocationLayers();
                if (mapboxInstance.isStyleLoaded()) addLocationLayers();
                else mapboxInstance.once('load', addLocationLayers);
                this.addSearchControl();
            }
        },
        locationFeatures() {
            return {
                type: 'FeatureCollection',
                features: this.collection
                    .filter(marker => hasMapCoordinates(
                        Number(marker.location?.latitude),
                        Number(marker.location?.longitude)
                    ))
                    .map(marker => ({
                        type: 'Feature',
                        geometry: {
                            type: 'Point',
                            coordinates: [Number(marker.location.longitude), Number(marker.location.latitude)]
                        },
                        properties: {
                            name: marker.name?.main || '',
                            title: marker.name?.title || '',
                            flag: marker.flag || ''
                        }
                    }))
            };
        },
        addSearchControl() {
            const geocoder = new MapboxGeocoder({
                accessToken: import.meta.env.VITE_MAPBOX_TOKEN,
                mapboxgl,
                marker: false,
                placeholder: this.$t('globalMap.searchPlaceholder'),
                localGeocoder: query => {
                    const normalizedQuery = query.trim().toLocaleLowerCase();
                    if (!normalizedQuery) return [];
                    return this.locationFeatures().features
                        .filter(feature => [feature.properties.name, feature.properties.title]
                            .some(value => value.toLocaleLowerCase().includes(normalizedQuery)))
                        .map((feature, index) => ({
                            type: 'Feature',
                            id: `micronation-${index}`,
                            place_name: feature.properties.title
                                ? `${feature.properties.name}, ${feature.properties.title}`
                                : feature.properties.name,
                            text: feature.properties.name,
                            place_type: ['micronation'],
                            center: feature.geometry.coordinates,
                            geometry: feature.geometry,
                            properties: {
                                name: feature.properties.name,
                                title: feature.properties.title,
                                flag: feature.properties.flag,
                                micronation: true
                            }
                        }));
                },
                localGeocoderOnly: false,
                render: feature => {
                    const label = String(feature.place_name || feature.text || '');
                    const safeLabel = label.replace(/[&<>"']/g, character => ({
                        '&': '&amp;',
                        '<': '&lt;',
                        '>': '&gt;',
                        '"': '&quot;',
                        "'": '&#39;'
                    })[character]);
                    const micronationClass = feature.properties?.micronation ? ' micronation-option' : '';
                    const micronationLabel = feature.properties?.micronation
                        ? ' <span class="micronation-option__kind">(micronation)</span>'
                        : '';
                    return `<div class="mapboxgl-ctrl-geocoder--suggestion-title${micronationClass}">${safeLabel}${micronationLabel}</div>`;
                }
            });
            geocoder.on('result', event => {
                if (!event.result.properties?.micronation) return;
                const { name, title, flag } = event.result.properties;
                if (!name) return;
                const content = this.micronationPopupContent(name, title, flag);
                new mapboxgl.Popup().setLngLat(event.result.center).setDOMContent(content).addTo(this.map);
            });
            this.map.addControl(geocoder, 'top-left');
        },
        addLocationLayers() {
            if (!this.map || this.map.getSource('micronations')) return;

            this.map.addSource('micronations', {
                type: 'geojson',
                data: this.locationFeatures(),
                cluster: true,
                clusterMaxZoom: 5,
                clusterRadius: 48
            });
            this.map.addLayer({
                id: 'micronation-clusters',
                type: 'circle',
                source: 'micronations',
                filter: ['has', 'point_count'],
                paint: {
                    'circle-color': '#2563eb',
                    'circle-radius': ['step', ['get', 'point_count'], 17, 10, 21, 50, 26],
                    'circle-stroke-width': 2,
                    'circle-stroke-color': '#ffffff'
                }
            });
            this.map.addLayer({
                id: 'micronation-cluster-count',
                type: 'symbol',
                source: 'micronations',
                filter: ['has', 'point_count'],
                layout: {
                    'text-field': ['get', 'point_count_abbreviated'],
                    'text-font': ['DIN Offc Pro Medium', 'Arial Unicode MS Bold'],
                    'text-size': 12
                },
                paint: { 'text-color': '#ffffff' }
            });
            this.map.addLayer({
                id: 'micronation-points',
                type: 'circle',
                source: 'micronations',
                filter: ['!', ['has', 'point_count']],
                paint: {
                    'circle-color': '#ef4444',
                    'circle-radius': 7,
                    'circle-stroke-width': 2,
                    'circle-stroke-color': '#ffffff'
                }
            });

            this.map.on('click', 'micronation-clusters', event => {
                const cluster = this.map.queryRenderedFeatures(event.point, { layers: ['micronation-clusters'] })[0];
                if (!cluster) return;
                this.map.getSource('micronations').getClusterExpansionZoom(cluster.properties.cluster_id, (error, zoom) => {
                    if (!error) this.map.easeTo({ center: cluster.geometry.coordinates, zoom });
                });
            });
            this.map.on('click', 'micronation-points', event => {
                const feature = this.map.queryRenderedFeatures(event.point, { layers: ['micronation-points'] })[0];
                if (!feature) return;
                const { name, title, flag } = feature.properties;
                const content = this.micronationPopupContent(name, title, flag);
                new mapboxgl.Popup().setLngLat(feature.geometry.coordinates).setDOMContent(content).addTo(this.map);
            });
            for (const layer of ['micronation-clusters', 'micronation-points']) {
                this.map.on('mouseenter', layer, () => { this.map.getCanvas().style.cursor = 'pointer'; });
                this.map.on('mouseleave', layer, () => { this.map.getCanvas().style.cursor = ''; });
            }
        },
        micronationPopupContent(name, title, flag) {
            const content = document.createElement('div');
            content.style.cssText = 'display: flex; flex-direction: column; align-items: center;';
            const label = document.createElement('p');
            label.textContent = title ? `${name}, ${title}` : name;
            label.style.cssText = 'color: black; font-size: 12px; text-align: center; margin: 0 0 8px;';
            content.appendChild(label);
            const link = document.createElement('a');
            const href = `/directory/${encodeURIComponent(name)}`;
            link.href = href;
            link.setAttribute('aria-label', name);
            link.addEventListener('click', event => {
                event.preventDefault();
                this.$router.push(href);
            });
            const image = document.createElement('img');
            image.src = flag;
            image.alt = '';
            image.width = 60;
            image.height = 40;
            image.style.cssText = 'display: block; object-fit: contain; border: 1px solid black;';
            link.appendChild(image);
            content.appendChild(link);
            return content;
        },
        updatePosition(e) {
            this.markerPosition = [e.target._lngLat.lng, e.target._lngLat.lat];
            this.coordinateInputs = {
                longitude: String(this.markerPosition[0]),
                latitude: String(this.markerPosition[1])
            };
            this.$emit('dragged-marker', this.markerPosition);
        },
        updateCoordinate(axis, value) {
            this.coordinateInputs[axis] = value;
            if (value === '' || !Number.isFinite(Number(value))) return;

            const position = [...this.markerPosition];
            position[axis === 'longitude' ? 0 : 1] = Number(value);
            this.markerPosition = position;
            this.map?.setCenter(position);
            this.$emit('dragged-marker', position);
        }
    }
}
</script>

<style scoped>
.mapbox-container {
    display: flex;
    justify-content: center;
}

:global(.mapbox-gl-fullscreen) {
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z' fill='%23333'/%3E%3C/svg%3E");
    background-size: 22px;
    background-repeat: no-repeat;
    background-position: center;
}

:global(.mapboxgl-ctrl-geocoder) {
    width: min(360px, calc(100vw - 64px));
    max-width: 100%;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    box-shadow: 0 2px 8px rgb(0 0 0 / 22%);
}

:global(.mapboxgl-ctrl-geocoder input[type='text']) {
    box-sizing: border-box;
    width: 100%;
    min-height: 42px;
    padding: 8px 40px 8px 38px;
    border: 0;
    border-radius: var(--radius-md);
    outline: none;
    color: var(--color-text);
    background: var(--color-surface);
    box-shadow: none;
}

:global(.mapboxgl-ctrl-geocoder input[type='text']:focus) {
    border: 0;
    outline: 3px solid color-mix(in srgb, var(--color-accent) 55%, transparent);
    outline-offset: 1px;
}

:global(.mapboxgl-ctrl-geocoder .suggestions) {
    overflow: hidden;
    border-radius: 0 0 var(--radius-md) var(--radius-md);
    color: var(--color-text);
    background: var(--color-surface);
}

:global(.mapboxgl-ctrl-geocoder .suggestions > li > a) {
    color: var(--color-text);
}

:global(.mapboxgl-ctrl-geocoder .suggestions > li.active > a),
:global(.mapboxgl-ctrl-geocoder .suggestions > li > a:hover) {
    color: var(--color-heading);
    background: var(--color-surface-raised);
}

:global(.mapboxgl-ctrl-geocoder .suggestions > li:has(.micronation-option) > a) {
    background: color-mix(in srgb, var(--assignation) 46%, var(--color-surface));
}

:global(.mapboxgl-ctrl-geocoder .suggestions > li:has(.micronation-option).active > a),
:global(.mapboxgl-ctrl-geocoder .suggestions > li:has(.micronation-option) > a:hover) {
    background: color-mix(in srgb, var(--assignation) 62%, var(--color-surface));
}

:global(.mapboxgl-ctrl-geocoder .micronation-option__kind) {
    color: var(--color-muted);
    font-size: 0.78em;
    font-weight: 500;
}

:global(.mapboxgl-ctrl-geocoder .mapboxgl-ctrl-geocoder--icon-search) {
    fill: var(--color-muted);
    top: 12px;
    left: 12px;
}

:global(.mapboxgl-ctrl-geocoder .mapboxgl-ctrl-geocoder--button) {
    display: grid;
    width: 24px !important;
    height: 24px !important;
    margin: 0 !important;
    padding: 0 !important;
    place-items: center;
    border: 1px solid var(--color-border) !important;
    border-radius: 50% !important;
    background: var(--color-surface) !important;
    color: var(--color-heading);
    line-height: 0 !important;
    cursor: pointer;
    top: 9px;
}

:global(.mapboxgl-ctrl-geocoder .mapboxgl-ctrl-geocoder--button:hover) {
    border-color: var(--color-accent) !important;
    color: var(--color-accent);
}

:global(.mapboxgl-ctrl-geocoder .mapboxgl-ctrl-geocoder--icon-close) {
    width: 12px;
    height: 12px;
    margin: 0;
    fill: currentColor;
}

.location-coordinates {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
    width: 100%;
    margin-top: 10px;
}

.location-coordinates label {
    display: grid;
    gap: 4px;
    color: var(--color-muted);
    font-size: 12px;
    font-weight: 600;
}

.location-coordinates input {
    box-sizing: border-box;
    min-width: 0;
    width: 100%;
    padding: 8px 10px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    color: var(--color-heading);
    background: var(--color-surface);
    font: inherit;
}
</style>
