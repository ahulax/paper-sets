/** Replaced with the real values before the first release. */
export const GUMROAD_PRODUCT_ID = 'JBlBbEKzdksD-vZBBuM1YA==';
export const BUY_URL = 'https://gumroad.com/l/szifr';
export const PRICE = '12 USD';

const VERIFY_URL = 'https://api.gumroad.com/v2/licenses/verify';

export interface LicenseRequest {
	url: string;
	method: 'POST';
	contentType: string;
	body: string;
	throw: false;
}

/** Sends one request. The plugin passes Obsidian's requestUrl, tests pass their own function. */
export type SendRequest = (request: LicenseRequest) => Promise<{ status: number; text: string }>;

export interface LicenseResult {
	unlocked: boolean;
	message: string;
}

const WRONG_KEY = 'This key was not found. Copy the whole key from your Gumroad receipt and try again.';
const TRY_LATER = 'Gumroad did not give a clear answer. Nothing is wrong with your key. Try again in a few minutes.';

function record(value: unknown): Record<string, unknown> | null {
	return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** Asks Gumroad about a key. This runs only when the user presses Unlock. */
export async function verifyLicense(typed: string, send: SendRequest): Promise<LicenseResult> {
	const key = typed.trim();
	if (!key) return { unlocked: false, message: 'Paste your license key first.' };

	let response: { status: number; text: string };
	try {
		response = await send({
			url: VERIFY_URL,
			method: 'POST',
			contentType: 'application/x-www-form-urlencoded',
			body:
				'product_id=' + encodeURIComponent(GUMROAD_PRODUCT_ID) + '&license_key=' + encodeURIComponent(key) + '&increment_uses_count=false',
			throw: false,
		});
	} catch {
		return { unlocked: false, message: 'No connection to Gumroad. Check your internet connection and press Unlock again.' };
	}

	let data: Record<string, unknown> | null = null;
	try {
		data = record(JSON.parse(response.text));
	} catch {
		data = null;
	}
	if (response.status >= 500 || response.status === 429 || !data) return { unlocked: false, message: TRY_LATER };
	if (data.success !== true && typeof data.message === 'string' && /disabled/i.test(data.message))
		return { unlocked: false, message: 'This license key has been turned off.' };
	if (data.success !== true) return { unlocked: false, message: WRONG_KEY };
	const purchase = record(data.purchase);
	if (!purchase) return { unlocked: false, message: TRY_LATER };
	if (purchase.refunded === true) return { unlocked: false, message: 'This order was refunded, so its key no longer works.' };
	const wonDispute = purchase.dispute_won === true;
	if ((purchase.chargebacked === true || purchase.disputed === true) && !wonDispute)
		return { unlocked: false, message: 'The payment for this order was disputed, so its key does not work.' };
	return { unlocked: true, message: 'Unlocked. Thank you. The key is saved, and no connection is needed from now on.' };
}
