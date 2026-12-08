'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { useRouter, useSearchParams } from 'next/navigation'
import React from 'react'
import { useForm } from 'react-hook-form'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { z } from 'zod'

// The reset flow has a single password field (as before the Phase 1
// form migration); the confirm-password schema lives in validation.ts
// for any future flow that needs it.
const formSchema = z.object({
  password: z.string().min(8, 'Password must be at least 8 characters.'),
})
type FormValues = z.infer<typeof formSchema>

export function ResetPasswordClient() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const token = searchParams.get('token') ?? ''
  const [serverError, setServerError] = React.useState<string | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(formSchema) })

  if (!token) return <p className="text-destructive text-sm">This reset link is incomplete. Use the full link from your reset email.</p>

  async function onSubmit(values: FormValues) {
    setServerError(null)
    const res = await fetch('/api/users/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, password: values.password }),
    })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      setServerError(data?.errors?.[0]?.message ?? 'Could not reset your password. The link may have expired.')
      return
    }
    router.push('/login')
  }

  return (
    <form className="space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
      <div className="space-y-2">
        <Label htmlFor="password">New password (at least 8 characters)</Label>
        <Input
          id="password"
          type="password"
          autoComplete="new-password"
          aria-invalid={!!errors.password}
          aria-describedby={errors.password ? 'password-error' : undefined}
          {...register('password')}
        />
        {errors.password && (
          <p id="password-error" className="text-destructive text-sm" role="alert">
            {errors.password.message}
          </p>
        )}
      </div>
      {serverError && (
        <p className="text-destructive text-sm" role="alert">
          {serverError}
        </p>
      )}
      <Button type="submit" loading={isSubmitting} className="w-full">
        Reset password
      </Button>
    </form>
  )
}
