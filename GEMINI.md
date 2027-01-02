# Gemini Review Entry

For repository-aware Gemini reviews, use these project documents as the source of truth:

1. .github/gemini-context.md
2. .gemini/styleguide.md
3. docs/rebuild/GUIDELINES.md - binding rules of the connection rebuild. They take precedence for
   connections, backend calls, polling and live state. Flag every violation in a review.

Interpret PRs using Touch-N-Stars domain constraints:
- Mobile control interface for N.I.N.A
- Communication via the Touch'N'Stars plugin; the N.I.N.A Advanced API is being replaced
- Safety and correctness of real session workflows over stylistic preferences
