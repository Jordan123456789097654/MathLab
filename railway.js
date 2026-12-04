// Railway control for the admin terminal. Talks to Railway's public GraphQL API with a token from the environment.
// Needs: RAILWAY_API_TOKEN, RAILWAY_SERVICE_ID, RAILWAY_ENVIRONMENT_ID.
// Token and IDs are never printed. Only the admin terminal can reach these functions.

const ENDPOINT = "https://backboard.railway.app/graphql/v2";
const TIMEOUT_MS = 15000;

export function railwayConfigured() {
	return !!(process.env.RAILWAY_API_TOKEN && process.env.RAILWAY_SERVICE_ID && process.env.RAILWAY_ENVIRONMENT_ID);
}

async function gql(query, variables) {
	if (!railwayConfigured()) {
		throw new Error("Railway is not configured. Set RAILWAY_API_TOKEN, RAILWAY_SERVICE_ID and RAILWAY_ENVIRONMENT_ID.");
	}
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
	try {
		const res = await fetch(ENDPOINT, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Authorization: "Bearer " + process.env.RAILWAY_API_TOKEN,
			},
			body: JSON.stringify({ query, variables }),
			signal: controller.signal,
		});
		const data = await res.json().catch(() => ({}));
		if (!res.ok) throw new Error("Railway answered " + res.status + ".");
		if (data.errors && data.errors.length) {
			// Show Railway's message, but never the token or the request.
			throw new Error("Railway: " + String(data.errors[0].message || "request failed").slice(0, 200));
		}
		return data.data;
	} catch (err) {
		if (err.name === "AbortError") throw new Error("Railway did not answer in time.");
		throw err;
	} finally {
		clearTimeout(timer);
	}
}

function ids() {
	return {
		serviceId: process.env.RAILWAY_SERVICE_ID,
		environmentId: process.env.RAILWAY_ENVIRONMENT_ID,
	};
}

// The latest deployments for this service, newest first.
export async function deployments(n = 5) {
	const data = await gql(
		`query deployments($input: DeploymentListInput!, $first: Int) {
			deployments(input: $input, first: $first) {
				edges { node { id status createdAt } }
			}
		}`,
		{ input: ids(), first: n },
	);
	const edges = data?.deployments?.edges || [];
	return edges.map((e) => e.node);
}

// Restarts the running deployment of this service.
export async function restart() {
	const data = await gql(
		`mutation restart($serviceId: String!, $environmentId: String!) {
			serviceInstanceRestart(serviceId: $serviceId, environmentId: $environmentId)
		}`,
		ids(),
	);
	return data?.serviceInstanceRestart === true;
}

// The most recent log lines of the latest deployment.
export async function logs(n = 50) {
	const list = await deployments(1);
	const latest = list[0];
	if (!latest) return [];
	const data = await gql(
		`query logs($deploymentId: String!, $limit: Int) {
			deploymentLogs(deploymentId: $deploymentId, limit: $limit) { timestamp severity message }
		}`,
		{ deploymentId: latest.id, limit: n },
	);
	return (data?.deploymentLogs || []).map((l) => `${l.timestamp} ${l.severity || ""} ${l.message}`);
}
