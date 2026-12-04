/**
 * @typedef {{
 *   element: string,
 *   routing_name: string,
 *   short_name: Record<string, string>,
 *   description: Record<string, string>,
 *   name?: Record<string, string>,
 *   subscribe?: string,
 * }} ActivityMetadata
 */

/**
 * @typedef {{
 *   metadata: ActivityMetadata,
 *   icon: string,
 *   load: () => Promise<unknown>,
 * }} Activity
 */

/**
 * @param {ActivityMetadata} metadata
 * @param {'name' | 'short_name' | 'description'} key
 * @param {string} lang
 */
export function getMetadataText(metadata, key, lang) {
    const texts = metadata[key] ?? {};
    return texts[lang] ?? texts[lang.toLowerCase().split(/[-_]/)[0]] ?? texts.en ?? '';
}
