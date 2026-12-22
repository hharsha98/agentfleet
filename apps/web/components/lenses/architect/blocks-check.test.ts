import assert from "node:assert/strict";
import test from "node:test";

import { BLOCKS, composeArchitectRequest, type BlockId } from "./blocks";
import { askForMissing, blocksInRequest, checkBlocks } from "./blocks-check";

const request = (blocks: BlockId[]) => composeArchitectRequest({ idea: "a shop", blocks, users: 1000, priorities: [] });

test("reads back exactly the blocks of a request from the table", () => {
  assert.deepEqual(blocksInRequest(request(["web", "phone", "backend", "db"])), ["web", "phone", "backend", "db"]);
  const all = BLOCKS.map((b) => b.id);
  assert.deepEqual(blocksInRequest(request(all)), all);
  assert.deepEqual(blocksInRequest("Design a chat system for me."), []);
  assert.deepEqual(blocksInRequest(request([])), []);
});

test("every block is recognised by its own name", () => {
  for (const b of BLOCKS) assert.deepEqual(checkBlocks([b.id], [b.label]).missing, [], b.label);
});

test("other people's words count too", () => {
  const labels = ["Web app", "Mobile app", "API gateway", "Auth service", "Core service", "Postgres", "Redis cache", "Object storage"];
  assert.deepEqual(checkBlocks(["web", "phone", "login", "gateway", "backend", "db", "cache", "files"], labels).missing, []);
});

test("names glued together still count", () => {
  assert.deepEqual(checkBlocks(["web", "phone", "gateway", "files"], ["Web_app", "Phone_app", "API_gateway", "File_storage"]).missing, []);
  assert.deepEqual(checkBlocks(["web", "phone", "gateway", "files"], ["WebApp", "PhoneApp", "APIGateway", "fileStorage"]).missing, []);
});

test("the blocks from the visitor's report are found missing", () => {
  const labels = ["Web app", "Mobile app", "API gateway", "Auth service", "Core service", "Job queue", "Background workers", "Object storage", "Postgres", "Redis cache"];
  assert.deepEqual(checkBlocks(["web", "phone", "login", "gateway", "backend", "ai", "notify", "db", "cache", "search"], labels).missing, ["ai", "notify", "search"]);
});

test("the follow-up names the missing blocks in plain words", () => {
  assert.match(askForMissing(["ai", "notify", "search"]), /include AI assistant, Notifications and Search, connected/);
  assert.match(askForMissing(["db"]), /include Database, connected/);
});
