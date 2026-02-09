/**
 * Response tokens for special agent behaviors
 */

/**
 * Silent reply token - used when agent has nothing to say
 * (e.g., heartbeat with no alerts, routine acknowledgment)
 * Agent should respond with ONLY this token, nothing else.
 */
export const SILENT_REPLY_TOKEN = "___";

/**
 * Heartbeat OK response - used when agent receives a heartbeat
 * poll and there's nothing that needs attention.
 */
export const HEARTBEAT_OK = "HEARTBEAT_OK";
