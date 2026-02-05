/**
 * CLI command handler for pairing management
 * Usage: adk-claw pairing <subcommand> <channel> [code|userId]
 */

import * as p from "@clack/prompts";
import {
	type AllowedUser,
	type Channel,
	consumePendingPair,
	formatTimeRemaining,
	getAllowlist,
	getPendingPairs,
	isValidChannel,
	type PendingPair,
	removeFromAllowlist,
	removePendingPair,
} from "../lib/pairing.js";

const SUPPORTED_CHANNELS: Channel[] = ["telegram"];

function showSupportedChannels(): void {
	p.log.info(`Supported channels: ${SUPPORTED_CHANNELS.join(", ")}`);
}

function showPairingHelp(): void {
	console.log(`
Pairing Management - Approve users to chat with your bot

Usage:
  adk-claw pairing <command> <channel> [code|userId]

Commands:
  list <channel>              List pending pairing requests
  approve <channel> <CODE>    Approve a pairing request
  deny <channel> <CODE>       Deny/remove a pending request
  users <channel>             List approved users
  remove <channel> <USER_ID>  Remove an approved user

Channels:
  telegram    Telegram bot users

Examples:
  adk-claw pairing list telegram
  adk-claw pairing approve telegram ABC12DEF
  adk-claw pairing deny telegram ABC12DEF
  adk-claw pairing users telegram
  adk-claw pairing remove telegram 6944859488
`);
}

function formatPendingPair(code: string, pair: PendingPair): string {
	const username = pair.username ? `@${pair.username}` : pair.userId;
	const remaining = formatTimeRemaining(pair.expiresAt);
	return `  ${code} - ${username} (expires in ${remaining})`;
}

function formatAllowedUser(user: AllowedUser): string {
	const username = user.username ? `@${user.username}` : user.userId;
	const added = new Date(user.addedAt).toLocaleDateString();
	return `  ${user.userId} - ${username} (added ${added})`;
}

async function listPendingPairs(channel: Channel): Promise<void> {
	const pending = getPendingPairs(channel);
	const entries = Object.entries(pending);

	if (entries.length === 0) {
		p.log.info(`No pending pairing requests for ${channel}`);
		return;
	}

	p.log.info(`Pending pairing requests for ${channel}:\n`);
	for (const [code, pair] of entries) {
		console.log(formatPendingPair(code, pair));
	}
	console.log();
	p.log.info(`Run: adk-claw pairing approve ${channel} <CODE>`);
}

async function approvePair(channel: Channel, code: string): Promise<void> {
	if (!code) {
		p.log.error("Please provide a pairing code");
		p.log.info(`Usage: adk-claw pairing approve ${channel} <CODE>`);
		return;
	}

	const pair = consumePendingPair(channel, code);

	if (!pair) {
		p.log.error(`Pairing code not found or expired: ${code.toUpperCase()}`);
		p.log.info(`Run: adk-claw pairing list ${channel}`);
		return;
	}

	const username = pair.username ? `@${pair.username}` : pair.userId;
	p.log.success(`Approved ${username} for ${channel}!`);
	p.log.info("They can now chat with your bot.");
}

async function denyPair(channel: Channel, code: string): Promise<void> {
	if (!code) {
		p.log.error("Please provide a pairing code");
		p.log.info(`Usage: adk-claw pairing deny ${channel} <CODE>`);
		return;
	}

	const removed = removePendingPair(channel, code);

	if (!removed) {
		p.log.error(`Pairing code not found: ${code.toUpperCase()}`);
		return;
	}

	p.log.success(`Denied pairing request: ${code.toUpperCase()}`);
}

async function listAllowedUsers(channel: Channel): Promise<void> {
	const users = getAllowlist(channel);

	if (users.length === 0) {
		p.log.info(`No approved users for ${channel}`);
		return;
	}

	p.log.info(`Approved users for ${channel}:\n`);
	for (const user of users) {
		console.log(formatAllowedUser(user));
	}
	console.log();
}

async function removeUser(channel: Channel, userId: string): Promise<void> {
	if (!userId) {
		p.log.error("Please provide a user ID");
		p.log.info(`Usage: adk-claw pairing remove ${channel} <USER_ID>`);
		return;
	}

	const removed = removeFromAllowlist(channel, userId);

	if (!removed) {
		p.log.error(`User not found: ${userId}`);
		return;
	}

	p.log.success(`Removed user ${userId} from ${channel} allowlist`);
}

export async function pairingCommand(args: string[]): Promise<void> {
	const [subcommand, channelArg, codeOrUserId] = args;

	// No subcommand - show help
	if (!subcommand) {
		showPairingHelp();
		return;
	}

	// Help subcommand
	if (subcommand === "help" || subcommand === "--help" || subcommand === "-h") {
		showPairingHelp();
		return;
	}

	// Validate channel for commands that need it
	if (!channelArg) {
		p.log.error("Please specify a channel");
		showSupportedChannels();
		return;
	}

	if (!isValidChannel(channelArg)) {
		p.log.error(`Unknown channel: ${channelArg}`);
		showSupportedChannels();
		return;
	}

	if (!SUPPORTED_CHANNELS.includes(channelArg)) {
		p.log.warn(`Channel ${channelArg} is not yet implemented`);
		showSupportedChannels();
		return;
	}

	const channel = channelArg;

	switch (subcommand) {
		case "list":
			await listPendingPairs(channel);
			break;
		case "approve":
			await approvePair(channel, codeOrUserId);
			break;
		case "deny":
			await denyPair(channel, codeOrUserId);
			break;
		case "users":
			await listAllowedUsers(channel);
			break;
		case "remove":
			await removeUser(channel, codeOrUserId);
			break;
		default:
			p.log.error(`Unknown subcommand: ${subcommand}`);
			showPairingHelp();
	}
}
