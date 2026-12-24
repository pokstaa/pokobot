import test from "node:test";
import assert from "node:assert/strict";
import { fetchProgramAccountsV2, fetchProgramAccountsV2Page } from "./holder-pagination.mjs";

const makeResponse = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers });

const account = { pubkey: "account", account: { data: ["AA==", "base64"] } };

test("follows paginationKey even when a page is shorter than the requested limit", async () => {
  const requests = [];
  const pages = [
    { result: { accounts: [account], paginationKey: "cursor-2" } },
    { result: { accounts: [account], paginationKey: null } }
  ];
  const result = await fetchProgramAccountsV2("program", "mint", "https://rpc.example", {
    fetchImpl: async (_url, init) => {
      requests.push(JSON.parse(init.body));
      return makeResponse(pages.shift());
    },
    sleep: async () => assert.fail("unexpected retry")
  });

  assert.equal(result.length, 2);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].params[1].limit, 10_000);
  assert.equal(requests[1].params[1].paginationKey, "cursor-2");
});

test("retries transient HTTP 429 using Retry-After", async () => {
  let calls = 0;
  const delays = [];
  const result = await fetchProgramAccountsV2("program", "mint", "https://rpc.example", {
    fetchImpl: async () => {
      calls++;
      return calls === 1
        ? makeResponse({ error: "rate limited" }, 429, { "Retry-After": "1" })
        : makeResponse({ result: { accounts: [account], paginationKey: null } });
    },
    sleep: async ms => delays.push(ms)
  });

  assert.equal(result.length, 1);
  assert.equal(calls, 2);
  assert.deepEqual(delays, [1_000]);
});

test("does not retry exhausted-credit responses", async () => {
  let calls = 0;
  await assert.rejects(
    fetchProgramAccountsV2("program", "mint", "https://rpc.example", {
      fetchImpl: async () => {
        calls++;
        return makeResponse({ error: "Monthly credits exhausted" }, 429);
      },
      sleep: async () => assert.fail("credit exhaustion must not be retried")
    }),
    /HTTP 429/
  );
  assert.equal(calls, 1);
});


test("streams every page to the aggregator without retaining account arrays", async () => {
  let calls = 0;
  let streamed = 0;
  const result = await fetchProgramAccountsV2("program", "mint", "https://rpc.example", {
    fetchImpl: async () => {
      calls++;
      return makeResponse({ result: { accounts: [account], paginationKey: calls < 25 ? "cursor-" + (calls + 1) : null } });
    },
    onPage: async (accounts, pageNumber) => {
      assert.equal(accounts.length, 1);
      assert.equal(pageNumber, calls - 1);
      streamed += accounts.length;
    },
    sleep: async () => assert.fail("unexpected retry")
  });
  assert.equal(calls, 25);
  assert.equal(streamed, 25);
  assert.deepEqual(result, { accountCount: 25 });
});


test("fetches exactly one holder page and returns its next cursor", async () => {
  let calls = 0;
  const page = await fetchProgramAccountsV2Page("program", "mint", "https://rpc.example", null, {
    fetchImpl: async (_url, init) => {
      calls++;
      const body = JSON.parse(init.body);
      assert.equal(body.params[1].limit, 10_000);
      return makeResponse({ result: { accounts: [account], paginationKey: "cursor-next" } });
    },
    sleep: async () => assert.fail("unexpected retry")
  });
  assert.equal(calls, 1);
  assert.equal(page.accounts.length, 1);
  assert.equal(page.paginationKey, "cursor-next");
});

test("fails closed rather than returning partial accounts at the page cap", async () => {
  await assert.rejects(
    fetchProgramAccountsV2("program", "mint", "https://rpc.example", {
      maxPages: 2,
      fetchImpl: async () => makeResponse({
        result: { accounts: [account], paginationKey: "more" }
      }),
      sleep: async () => assert.fail("unexpected retry")
    }),
    /no partial totals were returned/
  );
});
