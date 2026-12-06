import { betterAuth } from 'better-auth'
import { APIError } from 'better-auth/api'
import { tanstackStartCookies } from 'better-auth/tanstack-start'
import { GITHUB_ORG } from './github-org'

async function assertOrgMember(accessToken: string | undefined) {
  const response = await fetch(`https://api.github.com/user/memberships/orgs/${GITHUB_ORG}`, {
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${accessToken}`,
      'user-agent': 'metrics-web',
    },
  })
  const membership = response.ok ? ((await response.json()) as { state?: string }) : undefined
  if (membership?.state !== 'active') {
    throw new APIError('FORBIDDEN', {
      code: 'not_org_member',
      message: `Solo pueden entrar miembros de ${GITHUB_ORG} en GitHub.`,
    })
  }
}

export const auth = betterAuth({
  baseURL: { allowedHosts: ['localhost:*', 'metrics.alex-pincheira06.workers.dev'] },
  secret: process.env.BETTER_AUTH_SECRET,
  socialProviders: {
    github: {
      clientId: process.env.GITHUB_CLIENT_ID ?? '',
      clientSecret: process.env.GITHUB_CLIENT_SECRET ?? '',
      scope: ['read:org'],
      // Without a database this is the only provider hook that gets the access token on every sign-in.
      getAccountFields: async (tokens) => {
        await assertOrgMember(tokens.accessToken)
        return undefined
      },
    },
  },
  onAPIError: { errorURL: '/login' },
  plugins: [tanstackStartCookies()],
})
