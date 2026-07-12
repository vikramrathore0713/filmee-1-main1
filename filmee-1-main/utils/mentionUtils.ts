/**
 * Utility functions for parsing and handling @mentions in text
 */

/**
 * Extract unique usernames from @mentions in text
 * @param text - The text to parse for mentions (e.g., "Hey @john and @jane!")
 * @returns Array of unique lowercase usernames without the @ symbol
 */
export function extractMentions(text: string): string[] {
    if (!text) return [];

    // Match @username pattern - usernames can contain letters, numbers, and underscores
    const mentionRegex = /@([a-zA-Z0-9_]+)/g;
    const mentions: string[] = [];
    let match;

    while ((match = mentionRegex.exec(text)) !== null) {
        const username = match[1].toLowerCase();
        // Only add if not already in the list (unique)
        if (!mentions.includes(username)) {
            mentions.push(username);
        }
    }

    return mentions;
}
