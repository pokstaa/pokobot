# POKOBOT: free local-model background agent

This setup adds a local-model background agent on an Oracle Cloud Infrastructure (OCI) Always Free ARM VM. The repository also retains a separate manual Gemini workflow (`.github/workflows/pokobot-gemini-agent.yml`) for higher-capability hosted runs using the repository secret `GEMINI_API_KEY`. The local workflow is scheduled every six hours; the Gemini workflow is manual-only so it does not consume the Google free quota in the background. GitHub Actions coordinates work; Ollama performs local inference; OpenCode edits and tests the repository.

## What “unlimited” means here

- No Gemini/OpenAI/Anthropic API key, token meter or per-request inference bill.
- The local model can be called repeatedly while the VM is running.
- Work is scheduled four times per day (GitHub may delay scheduled starts), plus manual runs.
- The free VM is limited to 2 OCPUs and 12 GB RAM. GitHub currently lists Linux ARM64 self-hosted runner support as public preview. CPU-only inference is slow and the Qwen3 4B model is materially less capable than larger hosted coding models.
- OCI Always Free capacity is not guaranteed in every region, and Oracle may reclaim an idle VM under its published utilization rules. This is not guaranteed 24/7 compute or unlimited performance.
- Keep the instance and boot volume within the Always Free limits. Do not upgrade to Pay As You Go or create paid resources for this setup.

## Gemini option

If `GEMINI_API_KEY` is already configured in repository Settings → Secrets and variables → Actions, the Gemini workflow can be run independently from GitHub Actions → **POKOBOT Gemini engineering agent** → Run workflow. It is manual-only and consumes Google's applicable free quota. It also opens tested pull requests; it never merges or deploys.

## 1. Create the free VM

1. Create one Oracle Cloud Free Tier account at [Oracle Cloud Free Tier](https://www.oracle.com/cloud/free/). Oracle requires a valid credit/debit card for identity verification and may place a temporary authorization hold. Do not continue if you are not comfortable providing that.
2. Choose your home region carefully. Always Free compute must be provisioned in that home region.
3. In the OCI Console, create a VM instance:
   - Image: Ubuntu 24.04 ARM64.
   - Shape: VM.Standard.A1.Flex.
   - OCPUs: 2.
   - Memory: 12 GB.
   - Boot volume: 100 GB (within the Always Free block-volume allowance).
   - Confirm the shape and boot volume are marked Always Free eligible before creating.
4. Use a public subnet with a public IPv4 address for initial SSH access. Allow inbound TCP 22 only from your own current public IP. Keep outbound HTTPS (TCP 443) available.
5. Do not open inbound TCP 11434. Ollama stays bound to localhost. Do not expose the Ollama API to the internet.

If A1 capacity is unavailable, wait or try another availability domain in the same home region. Do not select a paid shape.

## 2. Add the GitHub runner

After this pull request is merged:

1. Open the repository Settings → Actions → Runners.
2. Choose **New self-hosted runner**, then **Linux** and **ARM64**.
3. Keep that page open and copy the short-lived registration token from the displayed command. Do not share it in ChatGPT or commit it.
4. SSH into the new Ubuntu VM.
5. Download and run the bootstrap script:

```bash
curl -fsSL https://raw.githubusercontent.com/pokstaa/sol-scout-elite/main/infra/oracle/bootstrap-runner.sh -o /tmp/bootstrap-pokobot.sh
sudo bash /tmp/bootstrap-pokobot.sh
```

6. When prompted, paste the short-lived runner registration token. The script hides the input and does not save the token in the repository.
7. Wait for the script to finish. It installs Node.js 22, Ollama, OpenCode, the local Qwen3 4B model, and a GitHub Actions runner labelled `pokobot-local`.

The first setup downloads several gigabytes and may take a while.

## 3. Verify and activate

- In GitHub Settings → Actions → Runners, the runner should show **Idle** and online.
- On the VM, run `ollama ps`; `qwen3:4b` should be listed as loaded.
- Open GitHub Actions → **POKOBOT local background development agent** → Run workflow for a first manual test.
- Subsequent runs are scheduled every six hours. They run on this VM, not on a metered hosted AI API.
- The agent leaves changes unstaged, runs the repository regression suite, and the trusted workflow creates a feature branch and PR only if tests pass. It never merges or deploys.

## Security and operational notes

- The runner is dedicated to this repository. Do not add `pull_request` triggers from forks or run untrusted PR code on it.
- The AI runs as a separate unprivileged `pokobot` Linux user. It cannot read the runner user's credentials or the GitHub write token. A separate trusted workflow step kills agent processes, takes back workspace ownership, and receives the token only to publish a tested branch and PR.
- The agent cannot modify its own workflow, bootstrap script, or instruction files during an automated task; the publish step rejects those paths.
- The runner requires outbound HTTPS to GitHub. The agent runs as a separate Linux user with write access only to the job workspace; runner credentials remain owned by the `actions` user. Ollama binds to localhost only; no model API port needs public ingress.
- Keep Ubuntu, the GitHub runner, Ollama and OpenCode updated. Review every agent PR before merging.
- To stop the runner: `sudo /opt/pokobot-runner/svc.sh stop`. To remove it, use the runner's `config.sh remove` flow and a fresh removal token from GitHub.
- To stop Ollama: `sudo systemctl stop ollama`.

## Official references

- [OCI Always Free resources and limits](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)
- [OCI Free Tier and card verification](https://www.oracle.com/cloud/free/)
- [GitHub self-hosted runners](https://docs.github.com/en/actions/reference/runners/self-hosted-runners)
- [Ollama Linux installation](https://docs.ollama.com/linux)
- [Ollama context length and memory guidance](https://docs.ollama.com/context-length)
- [OpenCode CLI automation](https://opencode.ai/docs/cli)
- [OpenCode Ollama models](https://opencode.ai/docs/models)
