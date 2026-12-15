const ALLOWED = [/^\s*@ts-(expect-error|ignore|nocheck)\b/, /^\/\s*<reference\s/];

export default {
  meta: {
    type: 'suggestion',
    messages: {
      comment: 'Comments are not allowed. Say it with names and structure instead.',
    },
    schema: [],
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          if (comment.type === 'Shebang') continue;
          if (ALLOWED.some((pattern) => pattern.test(comment.value))) continue;
          context.report({ loc: comment.loc, messageId: 'comment' });
        }
      },
    };
  },
};
