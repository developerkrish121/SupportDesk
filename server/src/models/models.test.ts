import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { EmailToken } from "./email-token.js";
import { Invitation } from "./invitation.js";
import { Membership } from "./membership.js";
import { Session } from "./session.js";
import { User } from "./user.js";
import { Workspace } from "./workspace.js";

describe("Phase 1 model safeguards", () => {
  it("does not select password hashes by default", () => {
    assert.equal(User.schema.path("passwordHash").options.select, false);
  });

  it("defines required unique identity and tenant indexes", () => {
    assert.ok(
      User.schema
        .indexes()
        .some(([index, options]) => index.email === 1 && options.unique),
    );
    assert.ok(
      Workspace.schema
        .indexes()
        .some(([index, options]) => index.slug === 1 && options.unique),
    );
    assert.ok(
      Membership.schema
        .indexes()
        .some(
          ([index, options]) =>
            index.workspaceId === 1 && index.userId === 1 && options.unique,
        ),
    );
    assert.ok(
      Session.schema
        .indexes()
        .some(([index, options]) => index.tokenHash === 1 && options.unique),
    );
    assert.ok(
      EmailToken.schema
        .indexes()
        .some(([index, options]) => index.tokenHash === 1 && options.unique),
    );
    assert.ok(
      Invitation.schema
        .indexes()
        .some(([index, options]) => index.tokenHash === 1 && options.unique),
    );
  });
});
