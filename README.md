# Blade War: Three Kingdoms — Gift Code Vault

A lightweight, zero-backend static web application for tracking and redeeming gift codes for **Blade War: Three Kingdoms** (`https://bladewar.evistagame.com/`), powered by **GitHub Pages** and **GitHub Actions**.

## Features
- **Static & Fast**: Pure HTML5, CSS3, and Vanilla JS with relative asset paths for seamless GitHub Pages (`/<repo-name>/`) hosting.
- **6-Language Localization**: `vi`, `en`, `zh-CN`, `zh-TW`, `ko`, `ja` with `localStorage` persistence and `?lang=<code>` URL support.
- **Automated Discord Sync**: Runs every 2 hours via GitHub Actions, pre-filters candidate codes with regex, and uses Google Gemini (`gemini-2.5-flash`) structured JSON output to eliminate false positives and translate rewards.
- **One-Click Copy & Search**: Instant clipboard copy feedback, status filtering (`All`, `Active`, `Expired`), and direct redemption portal link.

## Setup Guide

### 1. Create the Discord Relay Channel & Bot
1. Create a private Discord server and a text channel (e.g. `#giftcode-relay`).
2. Follow the official *Blade War: Three Kingdoms* announcement channel and set it to publish into your `#giftcode-relay` channel.
3. Create a Discord Application & Bot in the [Discord Developer Portal](https://discord.com/developers/applications), enable **Message Content Intent**, and invite the bot to your server with **Read Message History** and **View Channel** permissions.
4. Copy the **Bot Token** and the **Channel ID** (enable Developer Mode in Discord settings to right-click → Copy Channel ID).

### 2. Configure GitHub Secrets
In your GitHub repository, go to **Settings → Secrets and variables → Actions** and add:
- `DISCORD_BOT_TOKEN`: Your Discord bot token.
- `DISCORD_CHANNEL_IDS`: Comma-separated Discord channel IDs (defaults to `1508761547697160193,1554103025256112149,1507214223804207184` in server `1483306114148860066`).
- `GEMINI_API_KEY`: Your Google Gemini API key from [Google AI Studio](https://aistudio.google.com/).

### 3. Enable GitHub Pages
1. Go to **Settings → Pages**.
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Push to `main` or manually trigger **Sync Gift Codes & Deploy Pages** from the **Actions** tab.
