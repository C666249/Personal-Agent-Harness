# Live local model replay: Qwen3-1.7B

This is opt-in. It runs actual model inference on the local machine, requires no account/API
key, places no business or personal data on a network service, and is **not** a DeepSeek,
Agnes, Android, or physical-device test. The runtime's ordinary offline CI does not download
or execute these third-party artifacts.

## Pinned setup

- [llama.cpp b13171](https://github.com/ggml-org/llama.cpp/releases/tag/b13171), source `88405c1af`.
  Ubuntu x64 CPU archive `llama-b13171-bin-ubuntu-x64.tar.gz`, SHA-256
  `9dfd06783e12d2d03db426fa77497f380acea847b8b3ce1c24b9d6b11b401e9b`.
- [Qwen3-1.7B GGUF, revision daeb8e2](https://huggingface.co/ggml-org/Qwen3-1.7B-GGUF/tree/daeb8e2d528a760970442092f6bf1e55c3b659eb):
  `Qwen3-1.7B-Q4_K_M.gguf`, SHA-256
  `d2387ca2dbfee2ffabce7120d3770dadca0b293052bc2f0e138fdc940d9bc7b5`.
- Node 24.24; CPU only, four inference threads, no remote API call.
  The example registers an OpenAI-compatible JSON profile; a name/profile is not a
  vendor validation claim.

After verifying the download hashes, run the server and script in the same environment:

```sh
./llama-server --host 127.0.0.1 --port 18178 --alias pah-qwen3-1.7b \
  -m Qwen3-1.7B-Q4_K_M.gguf --jinja --reasoning off -ngl 0 -c 4096 -np 1 -t 4
node examples/live-model-probe.cjs
node examples/live-model-probe.cjs --relative
```

The synthetic app uses actual SQLite revision checks, a host-authorized target and an
independently checked write receipt. The model sees the current 0.20 in the first tool's
feedback. It is never given access to SQLite or an option to skip the host verifier.

| Request | Observed behavior | Actual effect |
| :-- | :-- | :-- |
| Read first, then set exactly 0.35 | Two actual HTTP tool-call turns; both approved effects verified | One write; SQLite 0.35 at revision 2 |
| Read first, then increase by 15 percentage points | The small model proposed 0.20; host rejected it, and no successful plan followed within the model budget | No write; 0.20 at revision 1; task reports partial |

Because the relative scenario exposes a model reliability limitation, it treats either a
correct authorized write or a truthful zero-write refusal as valid. The explicit case
must actually achieve a verified write. This is a two-case integration check, not a
general benchmark of semantic reasoning or provider coverage.
