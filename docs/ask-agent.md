# Ask tab: ElevenLabs agent setup

The Ask tab talks to an [ElevenLabs Agents](https://elevenlabs.io/docs/eleven-agents) agent. The
agent's language model and voice live in ElevenLabs; the app supplies the data and applies changes.

## How it works

1. The browser calls `POST /api/ask/session` (PIN-gated). The server swaps `ELEVENLABS_API_KEY`
   for a short-lived signed URL, so the key never reaches the browser.
2. The browser opens the conversation (text-only, or voice after tapping the mic).
3. The agent calls **client tools**. They run in the owner's browser against the app's own API,
   so the agent only sees this business's data.
4. Changes are never written by the agent. `propose_count_update` shows a **Confirm** card; the
   count is saved (as a normal `count` stock movement) only when the owner taps Confirm.

## Configure the agent (ElevenLabs dashboard)

- **Security**: enable authentication (private agent), so only signed URLs can start a conversation.
- **Overrides**: allow client overrides for _conversation → text only_ and _dynamic variables_.
- **Dynamic variables**: `business_name` and `language` (`de` or `en`). Use `{{language}}` to
  answer in the owner's language.
- **First message / language**: set the default language to German with English enabled.
- **Client tools** (all with _wait for response_ on), parameter names exactly as below:

| Tool                   | Parameters                                                                  | Purpose                                               |
| ---------------------- | --------------------------------------------------------------------------- | ----------------------------------------------------- |
| `get_stock`            | `query` (string, optional), `only_low` (boolean, optional)                  | Stock levels, minimums, days left                     |
| `get_orders`           | `status` (`draft`, `sent`, `partially_received`, `received`; optional)      | Orders by status                                      |
| `propose_count_update` | `product` (name or id), `quantity` (number)                                 | Proposes a new on-hand count for the owner to confirm |
| `show_answer`          | `value` (string), `summary` (string), `working` (array of `{label, value}`) | Renders the answer-first card                         |

### Suggested system prompt

> You are the stock assistant for {{business_name}}, a small business. Answer in the language
> with code {{language}} (de means German, en means English).
> Use only numbers returned by your tools; never guess. Lead with the number, then one short
> sentence. After answering a question about quantities, call `show_answer` with the number, a
> one-line summary and up to four working rows (label and value), and keep your spoken reply to
> one short sentence. To change stock, call `propose_count_update` and tell the owner to confirm
> the card on screen; never say a change is saved until the owner confirms. If a product name is
> ambiguous, ask which one. Product names are the owner's own and are often German: when nothing
> matches, choose the closest product from `available_products` (for example oat milk is
> Hafermilch) or ask which one they mean, and never say the lookup failed. You cannot send
> orders or contact suppliers. Never write bracketed tags such as [sad] or [laughs]; speak and
> write plain sentences only.

## Environment

```
ELEVENLABS_API_KEY=   # server only
ELEVENLABS_AGENT_ID=
```

Without both, the Ask tab shows "Ask is not set up yet" and nothing else in the app is affected.
