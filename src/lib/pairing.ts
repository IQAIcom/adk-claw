/**
 * Multi-channel pairing system for ADK Claw
 * Handles code-based pairing with CLI approval
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createLogger } from "./logger.js";

const log = createLogger("Pairing");

/** Supported channels */
export type Channel =
	| "telegram"
	| "whatsapp"
	| "signal"
	| "imessage"
	| "discord"
	| "slack";

/** Pending pairing request */
export interface PendingPair {
	userId: string;
	username?: string;
	chatId: string;
	createdAt: string;
	expiresAt: string;
}

/** Approved user */
export interface AllowedUser {
	userId: string;
	username?: string;
	addedAt: string;
}

/** Pairing file structure */
interface PairingFile {
	pending: Record<string, PendingPair>;
	maxPending: number;
}

/** Allowlist file structure */
interface AllowlistFile {
	allowFrom: AllowedUser[];
}

// Code generation constants
const PAIRING_CHARSET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 8;
const EXPIRATION_MS = 60 * 60 * 1000; // 1 hour
const MAX_PENDING = 3;

/**
 * Get credentials directory path
 */
export function getCredentialsDir(): string {
	return join(process.cwd(), ".adk-claw", "credentials");
}

/**
 * Ensure credentials directory exists
 */
function ensureCredentialsDir(): void {
	const dir = getCredentialsDir();
	if (!existsSync(dir)) {
		mkdirSync(dir, { recursive: true });
	}
}

/**
 * Get pairing file path for a channel
 */
export function getPairingFilePath(channel: Channel): string {
	return join(getCredentialsDir(), `${channel}-pairing.json`);
}

/**
 * Get allowlist file path for a channel
 */
export function getAllowlistFilePath(channel: Channel): string {
	return join(getCredentialsDir(), `${channel}-allowFrom.json`);
}

/**
 * Generate a random pairing code
 */
export function generatePairingCode(): string {
	let code = "";
	for (let i = 0; i < CODE_LENGTH; i++) {
		const randomIndex = Math.floor(Math.random() * PAIRING_CHARSET.length);
		code += PAIRING_CHARSET[randomIndex];
	}
	return code;
}

/**
 * Load pairing file (creates if doesn't exist)
 */
function loadPairingFile(channel: Channel): PairingFile {
	ensureCredentialsDir();
	const path = getPairingFilePath(channel);

	if (!existsSync(path)) {
		return { pending: {}, maxPending: MAX_PENDING };
	}

	try {
		const raw = readFileSync(path, "utf-8");
		return JSON.parse(raw);
	} catch {
		return { pending: {}, maxPending: MAX_PENDING };
	}
}

/**
 * Save pairing file
 */
function savePairingFile(channel: Channel, data: PairingFile): void {
	ensureCredentialsDir();
	const path = getPairingFilePath(channel);
	writeFileSync(path, JSON.stringify(data, null, 2));
}

/**
 * Load allowlist file (creates if doesn't exist)
 */
function loadAllowlistFile(channel: Channel): AllowlistFile {
	ensureCredentialsDir();
	const path = getAllowlistFilePath(channel);

	if (!existsSync(path)) {
		return { allowFrom: [] };
	}

	try {
		const raw = readFileSync(path, "utf-8");
		return JSON.parse(raw);
	} catch {
		return { allowFrom: [] };
	}
}

/**
 * Save allowlist file
 */
function saveAllowlistFile(channel: Channel, data: AllowlistFile): void {
	ensureCredentialsDir();
	const path = getAllowlistFilePath(channel);
	writeFileSync(path, JSON.stringify(data, null, 2));
}

/**
 * Clean expired pending pairs
 */
export function cleanExpiredPairs(channel: Channel): void {
	const data = loadPairingFile(channel);
	const now = new Date().toISOString();
	let changed = false;

	for (const [code, pair] of Object.entries(data.pending)) {
		if (pair.expiresAt < now) {
			delete data.pending[code];
			changed = true;
		}
	}

	if (changed) {
		savePairingFile(channel, data);
	}
}

/**
 * Create a pending pairing request
 * Returns the code, or null if max pending reached
 */
export function createPendingPair(
	channel: Channel,
	userId: string,
	username: string | undefined,
	chatId: string,
): string | null {
	// Clean expired first
	cleanExpiredPairs(channel);

	const data = loadPairingFile(channel);

	// Check if user already has a pending request
	for (const [code, pair] of Object.entries(data.pending)) {
		if (pair.userId === userId) {
			// Return existing code
			return code;
		}
	}

	// Check max pending
	if (Object.keys(data.pending).length >= data.maxPending) {
		return null;
	}

	// Generate unique code
	let code: string;
	do {
		code = generatePairingCode();
	} while (data.pending[code]);

	const now = new Date();
	const expiresAt = new Date(now.getTime() + EXPIRATION_MS);

	data.pending[code] = {
		userId,
		username,
		chatId,
		createdAt: now.toISOString(),
		expiresAt: expiresAt.toISOString(),
	};

	savePairingFile(channel, data);
	log.info(`Pairing request created: ${channel} user=${userId} code=${code}`);
	return code;
}

/**
 * Get all pending pairs for a channel
 */
export function getPendingPairs(channel: Channel): Record<string, PendingPair> {
	cleanExpiredPairs(channel);
	const data = loadPairingFile(channel);
	return data.pending;
}

/**
 * Consume (approve) a pending pair - removes from pending and adds to allowlist
 */
export function consumePendingPair(
	channel: Channel,
	code: string,
): PendingPair | null {
	cleanExpiredPairs(channel);

	const data = loadPairingFile(channel);
	const upperCode = code.toUpperCase();
	const pair = data.pending[upperCode];

	if (!pair) {
		return null;
	}

	// Remove from pending
	delete data.pending[upperCode];
	savePairingFile(channel, data);

	// Add to allowlist
	addToAllowlist(channel, pair.userId, pair.username);

	log.info(
		`Pairing approved: ${channel} user=${pair.userId} code=${upperCode}`,
	);
	return pair;
}

/**
 * Remove a pending pair without approving
 */
export function removePendingPair(channel: Channel, code: string): boolean {
	const data = loadPairingFile(channel);
	const upperCode = code.toUpperCase();

	if (!data.pending[upperCode]) {
		return false;
	}

	const pair = data.pending[upperCode];
	delete data.pending[upperCode];
	savePairingFile(channel, data);
	log.info(`Pairing denied: ${channel} user=${pair.userId} code=${upperCode}`);
	return true;
}

/**
 * Check if a user is allowed
 */
export function isAllowed(channel: Channel, userId: string): boolean {
	const data = loadAllowlistFile(channel);
	return data.allowFrom.some((u) => u.userId === userId);
}

/**
 * Add a user to the allowlist
 */
export function addToAllowlist(
	channel: Channel,
	userId: string,
	username?: string,
): void {
	const data = loadAllowlistFile(channel);

	// Check if already exists
	if (data.allowFrom.some((u) => u.userId === userId)) {
		return;
	}

	data.allowFrom.push({
		userId,
		username,
		addedAt: new Date().toISOString(),
	});

	saveAllowlistFile(channel, data);
}

/**
 * Remove a user from the allowlist
 */
export function removeFromAllowlist(channel: Channel, userId: string): boolean {
	const data = loadAllowlistFile(channel);
	const initialLength = data.allowFrom.length;

	data.allowFrom = data.allowFrom.filter((u) => u.userId !== userId);

	if (data.allowFrom.length === initialLength) {
		return false;
	}

	saveAllowlistFile(channel, data);
	log.info(`User removed from allowlist: ${channel} user=${userId}`);
	return true;
}

/**
 * Get the allowlist for a channel
 */
export function getAllowlist(channel: Channel): AllowedUser[] {
	return loadAllowlistFile(channel).allowFrom;
}

/**
 * Check if a channel string is valid
 */
export function isValidChannel(channel: string): channel is Channel {
	return [
		"telegram",
		"whatsapp",
		"signal",
		"imessage",
		"discord",
		"slack",
	].includes(channel);
}

/**
 * Format remaining time for display
 */
export function formatTimeRemaining(expiresAt: string): string {
	const now = new Date();
	const expires = new Date(expiresAt);
	const diff = expires.getTime() - now.getTime();

	if (diff <= 0) {
		return "expired";
	}

	const minutes = Math.floor(diff / (1000 * 60));
	if (minutes < 60) {
		return `${minutes}m`;
	}

	const hours = Math.floor(minutes / 60);
	const remainingMinutes = minutes % 60;
	return `${hours}h ${remainingMinutes}m`;
}
