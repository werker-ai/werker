import anthropic from '#lib/assets/logos/anthropic.svg';
import brave from '#lib/assets/logos/brave.svg';
import cloudflare from '#lib/assets/logos/cloudflare.svg';
import context7 from '#lib/assets/logos/context7.svg';
import deepwiki from '#lib/assets/logos/deepwiki.svg';
import discord from '#lib/assets/logos/discord.svg';
import exa from '#lib/assets/logos/exa.svg';
import firecrawl from '#lib/assets/logos/firecrawl.svg';
import fireworks from '#lib/assets/logos/fireworks.svg';
import github from '#lib/assets/logos/github.svg';
import gitlab from '#lib/assets/logos/gitlab.svg';
import googlegemini from '#lib/assets/logos/googlegemini.svg';
import groq from '#lib/assets/logos/groq.svg';
import kagi from '#lib/assets/logos/kagi.svg';
import linear from '#lib/assets/logos/linear.svg';
import linkup from '#lib/assets/logos/linkup.svg';
import mistralai from '#lib/assets/logos/mistralai.svg';
import modelcontextprotocol from '#lib/assets/logos/modelcontextprotocol.svg';
import openai from '#lib/assets/logos/openai.svg';
import openrouter from '#lib/assets/logos/openrouter.svg';
import slack from '#lib/assets/logos/slack.svg';
import stripe from '#lib/assets/logos/stripe.svg';
import svelte from '#lib/assets/logos/svelte.svg';
import tavily from '#lib/assets/logos/tavily.svg';
import typesafe from '#lib/assets/logos/typesafe.svg';
import vercel from '#lib/assets/logos/vercel.svg';
import x from '#lib/assets/logos/x.svg';

/**
 * Brand marks as asset URLs. They are single-colour shapes, drawn as
 * a mask so they take the text colour.
 *
 * - Exa, Firecrawl, Fireworks, Groq and Tavily:
 *   @lobehub/icons-static-svg 1.106.0 (MIT).
 * - Context7 (context7.com/brand), Linkup (linkup.so), TypeSafe
 *   (typesafe.ai) and DeepWiki (the Devin symbol, devin.ai/brand):
 *   each vendor's own site on 2026-11-24, with no licence stated.
 * - The rest: Simple Icons 15.22.0 (CC0).
 */
export const service_logos = {
	anthropic,
	brave,
	cloudflare,
	context7,
	deepwiki,
	discord,
	exa,
	firecrawl,
	fireworks,
	github,
	gitlab,
	googlegemini,
	groq,
	kagi,
	linear,
	linkup,
	mistralai,
	modelcontextprotocol,
	openai,
	openrouter,
	slack,
	stripe,
	svelte,
	tavily,
	typesafe,
	vercel,
	x,
};

export type ServiceLogoName = keyof typeof service_logos;
