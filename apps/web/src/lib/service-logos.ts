import anthropic from '#lib/assets/logos/anthropic.svg';
import cloudflare from '#lib/assets/logos/cloudflare.svg';
import discord from '#lib/assets/logos/discord.svg';
import github from '#lib/assets/logos/github.svg';
import gitlab from '#lib/assets/logos/gitlab.svg';
import googlegemini from '#lib/assets/logos/googlegemini.svg';
import linear from '#lib/assets/logos/linear.svg';
import mistralai from '#lib/assets/logos/mistralai.svg';
import modelcontextprotocol from '#lib/assets/logos/modelcontextprotocol.svg';
import openai from '#lib/assets/logos/openai.svg';
import openrouter from '#lib/assets/logos/openrouter.svg';
import slack from '#lib/assets/logos/slack.svg';
import stripe from '#lib/assets/logos/stripe.svg';
import svelte from '#lib/assets/logos/svelte.svg';
import vercel from '#lib/assets/logos/vercel.svg';
import x from '#lib/assets/logos/x.svg';

/**
 * Brand marks from Simple Icons 15.22.0 (CC0), as asset URLs. They are
 * single-colour shapes, drawn as a mask so they take the text colour.
 */
export const service_logos = {
	anthropic,
	googlegemini,
	mistralai,
	openrouter,
	x,
	cloudflare,
	discord,
	github,
	gitlab,
	linear,
	modelcontextprotocol,
	openai,
	slack,
	stripe,
	svelte,
	vercel,
};

export type ServiceLogoName = keyof typeof service_logos;
