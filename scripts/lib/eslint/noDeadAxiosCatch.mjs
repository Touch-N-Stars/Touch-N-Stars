// ESLint rule tns/no-dead-axios-catch.
//
// The global axios interceptor (src/utils/errorHandler.js) never rejects a failed request: it
// resolves it into { Success: false, StatusCode, Error, ...serverBody }. A `catch` that reads
// `error.response` around such a call therefore never runs with a response, and the failure
// slips through the success path instead. Authors and agents who know axios from elsewhere keep
// writing that pattern, so this rule reports it.
//
// Reported:
//   try { await apiService.x(); } catch (e) { e.response ... }
//   try { await axios.get(url); } catch (e) { const { response } = e; }
//   apiService.x().catch((e) => e.response ...)
//
// To stay free of false positives the rule only reports when EVERY awaited call in the `try`
// block is known to resolve on failure. An awaited store action or helper of unknown origin
// may reject through rawHttp & co., so its presence keeps the catch quiet, and so does a
// `throw` of anything but a freshly constructed error.
//
// Option `rejectingApiServiceMethods`: apiService methods that DO reject on a failed request
// (rawHttp, filesystem, native guider ...). eslint.config.js passes the list that
// src/services/__tests__/apiServiceErrorContract.test.js verifies against the real methods.

const AXIOS_METHODS = new Set([
  'get',
  'post',
  'put',
  'delete',
  'patch',
  'head',
  'options',
  'request',
]);
// Request helpers of src/services/api/core.js that go through the global instance.
const CORE_ENVELOPE_HELPERS = new Set(['simpleGetRequest', 'getWithParams']);
// Awaited calls that cannot produce an HTTP error.
const NEUTRAL_CALLEES = new Set(['nextTick', 'sleep', 'wait', 'delay']);
const PROMISE_COMBINATORS = new Set(['all', 'allSettled', 'race', 'any']);

function isFunctionNode(node) {
  return (
    node.type === 'FunctionDeclaration' ||
    node.type === 'FunctionExpression' ||
    node.type === 'ArrowFunctionExpression'
  );
}

function unwrapChain(node) {
  return node.type === 'ChainExpression' ? node.expression : node;
}

function propertyName(member) {
  if (member.computed) {
    return member.property.type === 'Literal' ? String(member.property.value) : null;
  }
  return member.property.type === 'Identifier' ? member.property.name : null;
}

// Visits every node below `root` without entering nested functions.
function walkOwnScope(root, visit) {
  const stack = [root];
  while (stack.length) {
    const node = stack.pop();
    if (!node || typeof node.type !== 'string') continue;
    visit(node);
    for (const key of Object.keys(node)) {
      if (key === 'parent') continue;
      const value = node[key];
      const children = Array.isArray(value) ? value : [value];
      for (const child of children) {
        if (child && typeof child.type === 'string' && !isFunctionNode(child)) stack.push(child);
      }
    }
  }
}

// Visits every node below `root`, nested functions included.
function walkAll(root, visit) {
  const stack = [root];
  while (stack.length) {
    const node = stack.pop();
    if (!node || typeof node.type !== 'string') continue;
    visit(node);
    for (const key of Object.keys(node)) {
      if (key === 'parent') continue;
      const value = node[key];
      const children = Array.isArray(value) ? value : [value];
      for (const child of children) {
        if (child && typeof child.type === 'string') stack.push(child);
      }
    }
  }
}

function containsCall(node) {
  let found = false;
  walkAll(node, (n) => {
    if (n.type === 'CallExpression' || n.type === 'NewExpression') found = true;
  });
  return found;
}

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Disallow reading error.response after calls that the global axios interceptor never rejects',
    },
    schema: [
      {
        type: 'object',
        properties: {
          rejectingApiServiceMethods: { type: 'array', items: { type: 'string' } },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      deadResponse:
        '`{{name}}.response` is never set here: the global axios interceptor (src/utils/errorHandler.js) resolves a failed request into { Success: false, StatusCode, Error } instead of rejecting. Check the resolved value, or use a rejecting client such as rawHttp (src/services/api/core.js).',
    },
  },

  create(context) {
    const rejecting = new Set(context.options[0]?.rejectingApiServiceMethods ?? []);
    const axiosNames = new Set();
    const apiServiceNames = new Set();
    const helperNames = new Set();

    function trackImport(node) {
      const source = String(node.source.value);
      for (const spec of node.specifiers) {
        const local = spec.local.name;
        if (source === 'axios' && spec.type === 'ImportDefaultSpecifier') axiosNames.add(local);
        if (/(^|\/)apiService(\.js)?$/.test(source) && spec.type === 'ImportDefaultSpecifier') {
          apiServiceNames.add(local);
        }
        if (
          /(^|\/)core(\.js)?$/.test(source) &&
          spec.type === 'ImportSpecifier' &&
          CORE_ENVELOPE_HELPERS.has(spec.imported.name)
        ) {
          helperNames.add(local);
        }
      }
    }

    // 'envelope' = resolves on failure, 'neutral' = cannot fail with an HTTP error,
    // 'unknown' = may reject with a response.
    function classifyCall(call) {
      const callee = unwrapChain(call.callee);
      if (callee.type === 'Identifier') {
        if (axiosNames.has(callee.name) || helperNames.has(callee.name)) return 'envelope';
        if (NEUTRAL_CALLEES.has(callee.name)) return 'neutral';
        return 'unknown';
      }
      if (callee.type !== 'MemberExpression') return 'unknown';
      const method = propertyName(callee);
      const object = unwrapChain(callee.object);

      // promise.then(cb) / .finally(cb): the outcome is the inner call's, as long as the
      // callbacks cannot start another request.
      if ((method === 'then' || method === 'finally') && object.type === 'CallExpression') {
        if (call.arguments.some(containsCall)) return 'unknown';
        return classifyCall(object);
      }
      if (object.type === 'Identifier') {
        if (axiosNames.has(object.name)) return AXIOS_METHODS.has(method) ? 'envelope' : 'unknown';
        if (apiServiceNames.has(object.name)) {
          return method && !rejecting.has(method) ? 'envelope' : 'unknown';
        }
        if (object.name === 'Promise' && PROMISE_COMBINATORS.has(method)) {
          const [list] = call.arguments;
          if (list?.type !== 'ArrayExpression') return 'unknown';
          return combine(list.elements.map((el) => classifyAwaited(el)));
        }
      }
      // apiService.namespace.method()
      if (
        object.type === 'MemberExpression' &&
        object.object.type === 'Identifier' &&
        apiServiceNames.has(object.object.name)
      ) {
        const namespace = propertyName(object);
        return namespace && method && !rejecting.has(`${namespace}.${method}`)
          ? 'envelope'
          : 'unknown';
      }
      return 'unknown';
    }

    function classifyAwaited(node) {
      if (!node) return 'neutral';
      const expr = unwrapChain(node);
      if (expr.type === 'CallExpression') return classifyCall(expr);
      // await new Promise((r) => setTimeout(r, ms))
      if (
        expr.type === 'NewExpression' &&
        expr.callee.type === 'Identifier' &&
        expr.callee.name === 'Promise'
      ) {
        return 'neutral';
      }
      return 'unknown';
    }

    function combine(kinds) {
      if (kinds.includes('unknown')) return 'unknown';
      return kinds.includes('envelope') ? 'envelope' : 'neutral';
    }

    // First place in `body` where the error's response is read, or null.
    function findResponseRead(body, name) {
      let hit = null;
      walkAll(body, (node) => {
        if (hit) return;
        if (
          node.type === 'MemberExpression' &&
          node.object.type === 'Identifier' &&
          node.object.name === name &&
          propertyName(node) === 'response'
        ) {
          hit = node;
        }
        if (
          node.type === 'VariableDeclarator' &&
          node.id.type === 'ObjectPattern' &&
          node.init?.type === 'Identifier' &&
          node.init.name === name &&
          node.id.properties.some(
            (p) => p.type === 'Property' && !p.computed && p.key.name === 'response'
          )
        ) {
          hit = node;
        }
      });
      return hit;
    }

    function patternReadsResponse(param) {
      return (
        param?.type === 'ObjectPattern' &&
        param.properties.some(
          (p) => p.type === 'Property' && !p.computed && p.key.name === 'response'
        )
      );
    }

    return {
      ImportDeclaration: trackImport,

      TryStatement(node) {
        if (!node.handler) return;
        const kinds = [];
        walkOwnScope(node.block, (n) => {
          if (n.type === 'AwaitExpression') kinds.push(classifyAwaited(n.argument));
          // `throw new Error(...)` carries no response; rethrowing a caught value might.
          if (n.type === 'ThrowStatement' && n.argument.type !== 'NewExpression') {
            kinds.push('unknown');
          }
        });
        if (combine(kinds) !== 'envelope') return;

        const param = node.handler.param;
        if (patternReadsResponse(param)) {
          context.report({ node: param, messageId: 'deadResponse', data: { name: 'error' } });
          return;
        }
        if (param?.type !== 'Identifier') return;
        const hit = findResponseRead(node.handler.body, param.name);
        if (hit)
          context.report({ node: hit, messageId: 'deadResponse', data: { name: param.name } });
      },

      // apiService.x().catch((e) => e.response)
      CallExpression(node) {
        const callee = unwrapChain(node.callee);
        if (callee.type !== 'MemberExpression' || propertyName(callee) !== 'catch') return;
        const inner = unwrapChain(callee.object);
        if (inner.type !== 'CallExpression' || classifyCall(inner) !== 'envelope') return;
        const handler = node.arguments[0];
        if (!handler || !isFunctionNode(handler)) return;
        const param = handler.params[0];
        if (patternReadsResponse(param)) {
          context.report({ node: param, messageId: 'deadResponse', data: { name: 'error' } });
          return;
        }
        if (param?.type !== 'Identifier') return;
        const hit = findResponseRead(handler.body, param.name);
        if (hit)
          context.report({ node: hit, messageId: 'deadResponse', data: { name: param.name } });
      },
    };
  },
};
