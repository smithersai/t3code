import { assert, describe } from "@effect/vitest";

import { createOxlintRuleHarness } from "../test/utils.ts";

const rule = createOxlintRuleHarness("t3code/no-inline-schema-compile");

describe("t3code/no-inline-schema-compile", () => {
  rule.valid(
    "allows schema compilers hoisted to module scope",
    `
      import { Schema } from "effect";

      const User = Schema.Struct({ name: Schema.String });
      const decodeUser = Schema.decodeUnknownEffect(User);

      export const parseUser = (input: unknown) => decodeUser(input);
    `,
  );

  rule.valid(
    "allows factory helpers that return a precompiled decoder",
    `
      import { Schema } from "effect";

      export const makeParser = <A, I>(schema: Schema.Codec<A, I>) => {
        const decode = Schema.decodeUnknownEffect(schema);
        return (input: unknown) => decode(input);
      };
    `,
  );

  rule.valid(
    "allows schema construction helpers that use encode transformations",
    `
      import { Schema } from "effect";

      export const makePrettyJson = <S extends Schema.Top>(schema: S) =>
        Schema.fromJsonString(schema).pipe(
          Schema.encode({
            decode: Schema.String,
            encode: Schema.String,
          }),
        );
    `,
  );

  rule.valid(
    "allows dynamic schema parameters that cannot be hoisted to module scope",
    `
      import { Schema } from "effect";

      export const parseWith = <A, I>(schema: Schema.Codec<A, I>, input: unknown) =>
        Schema.decodeUnknownEffect(schema)(input);

      export const parseMember = (options, input) => Schema.decodeUnknownEffect(options.schema)(input);
      export const parseArray = (schema, input) => Schema.decodeUnknownSync(Schema.Array(schema))(input);
      export const parseLazy = (schema, input) =>
        Schema.decodeUnknownSync(Schema.suspend(() => schema))(input);
      export const makeReader = (Field) => (input) =>
        Schema.decodeUnknownSync(Schema.Struct({ field: Field }))(input);
    `,
  );

  rule.valid(
    "allows nested fromJsonString calls around a dynamic schema parameter",
    `
      import { Schema } from "effect";

      export const parseNestedJson = (schema, input) =>
        Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.fromJsonString(schema)))(input);
    `,
  );

  rule.invalid(
    "reports schema compilers inside function bodies",
    `
      import { Schema } from "effect";

      const User = Schema.Struct({ name: Schema.String });

      export const parseUser = (input: unknown) => Schema.decodeUnknownEffect(User)(input);
    `,
    (output) => {
      assert.match(output, /Hoist Schema\.decodeUnknownEffect/);
    },
  );

  rule.invalid(
    "reports static members even inside a function with a similarly named parameter",
    `
      import { Schema } from "effect";

      const options = { schema: Schema.String };
      export const parse = (schema: unknown) => Schema.decodeUnknownSync(options.schema)(schema);
    `,
  );

  rule.invalid(
    "reports inline schema literals as high confidence findings",
    `
      import { Schema } from "effect";

      export const parseUser = (input: unknown) =>
        Schema.decodeUnknownEffect(Schema.Struct({ name: Schema.String }))(input);
    `,
    (output) => {
      assert.match(output, /inline schema literal and the compiled function/);
    },
  );

  rule.invalid(
    "reports nested fromJsonString calls around a static schema as high confidence findings",
    `
      import { Schema } from "effect";

      const User = Schema.Struct({ name: Schema.String });

      export const parseNestedJson = (input: unknown) =>
        Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.fromJsonString(User)))(input);
    `,
    (output) => {
      assert.match(output, /both the inline schema literal and the compiled function are rebuilt/);
    },
  );

  rule.invalid(
    "reports a built-in schema compiled in a function declaration exactly once",
    `
      import { Schema } from "effect";

      export function parseEmpty() {
        return Schema.decodeUnknownEffect(Schema.String)("");
      }
    `,
    (output) => {
      assert.strictEqual(output.match(/Hoist Schema\.decodeUnknownEffect/g)?.length, 1);
      assert.match(output, /the compiled function is rebuilt on every call/);
    },
  );
});
