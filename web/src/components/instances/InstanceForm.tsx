/*
 * Copyright (c) 2025-2026, s0up and the autobrr contributors.
 * SPDX-License-Identifier: GPL-2.0-or-later
 */

import { Button } from "@/components/ui/button"
import { CountryOption } from "@/components/instances/CountryOption"
import { FieldHelp } from "@/components/ui/field-help"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { getCountryOptions } from "@/lib/countryFlags"
import { bytesToGbInput, gbToBytes } from "@/lib/space"
import { useInstances } from "@/hooks/useInstances"
import { DEFAULT_REANNOUNCE_SETTINGS, instanceUrlSchema } from "@/lib/instance-validation"
import { formatErrorMessage } from "@/lib/utils"
import type { Instance, InstanceFormData } from "@/types"
import { useForm } from "@tanstack/react-form"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

type InstanceAuthType = "none" | "usernamePassword" | "apiKey"

interface InstanceFormProps {
  instance?: Instance
  /** Pre-fills form fields when creating a new instance (for clone/duplicate) */
  defaultValues?: InstanceFormData
  /** Called on create/update success. When creating a new instance the
   *  fresh instance ID is passed so callers can chain additional setup. */
  onSuccess: (newInstanceId?: number) => void
  onCancel: () => void
  /** When provided, renders without internal buttons (for external DialogFooter) */
  formId?: string
}

function getInstanceAuthType(instance?: Instance, defaultValues?: InstanceFormData): InstanceAuthType {
  if (instance?.hasApiKey) return "apiKey"
  if (instance?.username) return "usernamePassword"
  // When cloning, derive auth type from defaultValues
  if (defaultValues?.apiKey && defaultValues.apiKey !== "<redacted>") return "apiKey"
  if (defaultValues?.username) return "usernamePassword"
  return "none"
}

function getInstanceFormDefaults(instance?: Instance): InstanceFormData {
  return {
    name: instance?.name ?? "",
    host: instance?.host ?? "http://localhost:8080",
    username: instance?.username ?? "",
    password: "",
    apiKey: instance?.hasApiKey ? "<redacted>" : "",
    basicUsername: instance?.basicUsername ?? "",
    basicPassword: instance?.basicUsername ? "<redacted>" : "",
    tlsSkipVerify: instance?.tlsSkipVerify ?? false,
    hasLocalFilesystemAccess: instance?.hasLocalFilesystemAccess ?? false,
    dailyTrafficEnabled: instance?.dailyTrafficEnabled ?? true,
    totalSpaceGb: bytesToGbInput(instance?.totalSpaceBytes),
    reannounceSettings: instance?.reannounceSettings ?? DEFAULT_REANNOUNCE_SETTINGS,
  }
}

function getAuthValidationError(data: InstanceFormData, authType: InstanceAuthType, instance?: Instance, isCloneMode = false) {
  if (authType === "usernamePassword") {
    if (!data.username?.trim()) {
      return "Username is required for username/password authentication"
    }

    // Password can be left empty when editing (keeps the existing one) or when
    // cloning (the backend copies the source instance's credentials).
    if (!data.password?.trim() && !instance?.username && !isCloneMode) {
      return "Password is required for username/password authentication"
    }
  }

  if (authType === "apiKey") {
    const hasPreservedAPIKey = instance?.hasApiKey && data.apiKey === "<redacted>"
    const hasCloneAPIKey = isCloneMode && data.apiKey === "<redacted>"
    if (!hasPreservedAPIKey && !hasCloneAPIKey && !data.apiKey?.trim()) {
      return "API key is required for API key authentication"
    }
  }

  return undefined
}

export function InstanceForm({ instance, defaultValues, onSuccess, onCancel, formId }: InstanceFormProps) {
  const { t } = useTranslation("instances")
  const { createInstance, updateInstance, isCreating, isUpdating } = useInstances()
  const [showBasicAuth, setShowBasicAuth] = useState(!!instance?.basicUsername)
  const [authType, setAuthType] = useState<InstanceAuthType>(() => getInstanceAuthType(instance, defaultValues))

  const handleSubmit = (data: InstanceFormData) => {
    const isCloneMode = defaultValues?.cloneInstanceId != null
    const authValidationError = getAuthValidationError(data, authType, instance, isCloneMode)
    if (authValidationError) {
      toast.error(t("form.toast.missingCredentialsTitle"), {
        description: authValidationError,
      })
      return
    }

    let submitData: InstanceFormData

    if (showBasicAuth) {
      // If basic auth is enabled, only include basicPassword if it's not the redacted placeholder
      if (data.basicPassword === "<redacted>") {
        // Don't send basicPassword at all - this preserves existing password
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { basicPassword, ...dataWithoutPassword } = data
        submitData = dataWithoutPassword
      } else {
        // Send the actual password (could be empty to clear, or new password)
        submitData = data
      }
    } else {
      // Basic auth disabled - clear basic auth credentials
      submitData = {
        ...data,
        basicUsername: "",
        basicPassword: "",
      }
    }

    if (authType === "none") {
      submitData = {
        ...submitData,
        username: "",
        password: "",
        apiKey: "",
      }
    }

    if (authType === "usernamePassword") {
      submitData = {
        ...submitData,
        apiKey: "",
      }
      if (submitData.password === "") {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { password, ...rest } = submitData
        submitData = rest
      }
    }

    if (authType === "apiKey") {
      submitData = {
        ...submitData,
        username: "",
        password: "",
      }
      if (submitData.apiKey === "" || submitData.apiKey === "<redacted>") {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { apiKey, ...rest } = submitData
        submitData = rest
      }
    }

    // Capacity is edited in GB; the API stores bytes. A blank input clears it,
    // which makes percentage conditions skip on this instance.
    const { totalSpaceGb, ...withoutGbInput } = submitData
    submitData = { ...withoutGbInput, totalSpaceBytes: gbToBytes(totalSpaceGb) ?? 0 }

    if (instance) {
      updateInstance({ id: instance.id, data: submitData }, {
        onSuccess: () => {
          toast.success(t("form.toast.instanceUpdatedTitle"), {
            description: t("form.toast.instanceUpdatedDescription"),
          })
          onSuccess()
        },
        onError: (error) => {
          toast.error(t("form.toast.updateFailedTitle"), {
            description: error instanceof Error ? formatErrorMessage(error.message) : t("form.toast.updateFailedDescription"),
          })
        },
      })
    } else {
      createInstance(submitData, {
        onSuccess: (data: Instance) => {
          toast.success(t("form.toast.instanceCreatedTitle"), {
            description: t("form.toast.instanceCreatedDescription"),
          })
          onSuccess(data.id)
        },
        onError: (error) => {
          toast.error(t("form.toast.createFailedTitle"), {
            description: error instanceof Error ? formatErrorMessage(error.message) : t("form.toast.createFailedDescription"),
          })
        },
      })
    }
  }

  const form = useForm({
    defaultValues: defaultValues ?? getInstanceFormDefaults(instance),
    onSubmit: ({ value }) => {
      handleSubmit(value)
    },
  })

  const prevInstanceId = useRef(instance?.id)
  useEffect(() => {
    if (prevInstanceId.current !== instance?.id) {
      prevInstanceId.current = instance?.id
      form.reset(getInstanceFormDefaults(instance))
      setShowBasicAuth(!!instance?.basicUsername)
      setAuthType(getInstanceAuthType(instance))
    }
  }, [instance, form])

  return (
    <>
      <form
        id={formId}
        onSubmit={(e) => {
          e.preventDefault()
          form.handleSubmit()
        }}
        className="space-y-4"
      >
        <form.Field
          name="name"
          validators={{
            onChange: ({ value }) =>
              !value ? t("form.validation.nameRequired") : undefined,
          }}
        >
          {(field) => (
            <div className="space-y-2">
              <Label htmlFor={field.name}>{t("form.labels.instanceName")}</Label>
              <Input
                id={field.name}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
                placeholder={t("form.placeholders.instanceName")}
                data-1p-ignore
                autoComplete="off"
              />
              {field.state.meta.isTouched && field.state.meta.errors[0] && (
                <p className="text-sm text-destructive">{field.state.meta.errors[0]}</p>
              )}
            </div>
          )}
        </form.Field>

        <form.Field
          name="host"
          validators={{
            onChange: ({ value }) => {
              const result = instanceUrlSchema.safeParse(value)
              return result.success ? undefined : result.error.issues[0]?.message
            },
          }}
        >
          {(field) => (
            <div className="space-y-2">
              <Label htmlFor={field.name}>{t("form.labels.url")}</Label>
              <Input
                id={field.name}
                value={field.state.value}
                onBlur={() => {
                  field.handleBlur()
                  const parsed = instanceUrlSchema.safeParse(field.state.value)
                  if (parsed.success && parsed.data !== field.state.value) {
                    field.handleChange(parsed.data)
                  }
                }}
                onChange={(e) => field.handleChange(e.target.value)}
                placeholder={t("form.placeholders.url")}
              />
              {field.state.meta.isTouched && field.state.meta.errors[0] && (
                <p className="text-sm text-destructive">{field.state.meta.errors[0]}</p>
              )}
            </div>
          )}
        </form.Field>

        <form.Field name="tlsSkipVerify">
          {(field) => (
            <div className="flex items-center justify-between gap-4 rounded-lg border bg-muted/40 p-4">
              <Label htmlFor="tls-skip-verify" className="flex items-center gap-2">
                {t("form.labels.skipTlsVerification")}
                <FieldHelp>{t("form.labels.skipTlsDescription")}</FieldHelp>
              </Label>
              <Switch
                id="tls-skip-verify"
                checked={field.state.value}
                onCheckedChange={(checked) => field.handleChange(checked)}
              />
            </div>
          )}
        </form.Field>

        <form.Field name="hasLocalFilesystemAccess">
          {(field) => (
            <div className="flex items-center justify-between gap-4 rounded-lg border bg-muted/40 p-4">
              <Label htmlFor="local-filesystem-access" className="flex items-center gap-2">
                {t("form.labels.localFilesystemAccess")}
                <FieldHelp>{t("form.labels.localFilesystemDescription")}</FieldHelp>
              </Label>
              <Switch
                id="local-filesystem-access"
                checked={field.state.value}
                onCheckedChange={(checked) => field.handleChange(checked)}
              />
            </div>
          )}
        </form.Field>

        <div className="space-y-2">
          <Label htmlFor="auth-type" className="flex items-center gap-2">
            {t("form.labels.authType")}
            <FieldHelp>{t("form.labels.authTypeDescription")}</FieldHelp>
          </Label>
          <select
            id="auth-type"
            value={authType}
            onChange={(e) => setAuthType(e.target.value as InstanceAuthType)}
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background"
          >
            <option value="none">{t("form.authType.none")}</option>
            <option value="usernamePassword">{t("form.authType.usernamePassword")}</option>
            <option value="apiKey">{t("form.authType.apiKey")}</option>
          </select>
        </div>

        {authType === "usernamePassword" && (
          <>
            <form.Field name="username">
              {(field) => (
                <div className="space-y-2">
                  <Label htmlFor={field.name}>{t("form.labels.username")}</Label>
                  <Input
                    id={field.name}
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                    placeholder={t("form.placeholders.username")}
                    data-1p-ignore
                    autoComplete="off"
                  />
                </div>
              )}
            </form.Field>

            <form.Field
              name="password"
            >
              {(field) => (
                <div className="space-y-2">
                  <Label htmlFor={field.name}>{t("form.labels.password")}</Label>
                  <Input
                    id={field.name}
                    type="password"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                    placeholder={
                      instance
                        ? t("form.placeholders.passwordExisting")
                        : defaultValues?.cloneInstanceId
                          ? t("form.placeholders.passwordClone")
                          : t("form.placeholders.passwordNew")
                    }
                    data-1p-ignore
                    autoComplete="off"
                  />
                  {field.state.meta.isTouched && field.state.meta.errors[0] && (
                    <p className="text-sm text-destructive">{field.state.meta.errors[0]}</p>
                  )}
                </div>
              )}
            </form.Field>
          </>
        )}

        {authType === "apiKey" && (
          <form.Field name="apiKey">
            {(field) => (
              <div className="space-y-2">
                <Label htmlFor={field.name}>{t("form.authType.apiKey")}</Label>
                <Input
                  id={field.name}
                  type="password"
                  value={field.state.value}
                  onBlur={() => {
                    field.handleBlur()
                    if (instance?.hasApiKey && field.state.value === "") {
                      field.handleChange("<redacted>")
                    }
                  }}
                  onFocus={() => {
                    if (field.state.value === "<redacted>") {
                      field.handleChange("")
                    }
                  }}
                  onChange={(e) => field.handleChange(e.target.value)}
                  placeholder={instance ? t("form.placeholders.apiKeyExisting") : t("form.placeholders.apiKeyNew")}
                  data-1p-ignore
                  autoComplete="off"
                />
              </div>
            )}
          </form.Field>
        )}

        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <Label htmlFor="basic-auth-toggle" className="flex items-center gap-2">
              {t("form.labels.httpBasicAuth")}
              <FieldHelp>{t("form.labels.httpBasicAuthDescription")}</FieldHelp>
            </Label>
            <Switch
              id="basic-auth-toggle"
              checked={showBasicAuth}
              onCheckedChange={setShowBasicAuth}
            />
          </div>

          {showBasicAuth && (
            <div className="space-y-4 pl-6 border-l-2 border-muted">
              <form.Field name="basicUsername">
                {(field) => (
                  <div className="space-y-2">
                    <Label htmlFor={field.name}>{t("form.labels.basicAuthUsername")}</Label>
                    <Input
                      id={field.name}
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      placeholder={t("form.placeholders.basicAuthUsername")}
                      data-1p-ignore
                      autoComplete="off"
                    />
                  </div>
                )}
              </form.Field>

              <form.Field
                name="basicPassword"
                validators={{
                  onChange: ({ value }) =>
                    showBasicAuth && value === "" ? t("form.validation.basicAuthPasswordRequired") : undefined,
                }}
              >
                {(field) => (
                  <div className="space-y-2">
                    <Label htmlFor={field.name}>{t("form.labels.basicAuthPassword")}</Label>
                    <Input
                      id={field.name}
                      type="password"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onFocus={() => {
                        // Clear the redacted placeholder when user focuses to edit
                        if (field.state.value === "<redacted>") {
                          field.handleChange("")
                        }
                      }}
                      onChange={(e) => field.handleChange(e.target.value)}
                      placeholder={t("form.placeholders.basicAuthPassword")}
                      data-1p-ignore
                      autoComplete="off"
                    />
                    {field.state.meta.errors[0] && (
                      <p className="text-sm text-destructive">{field.state.meta.errors[0]}</p>
                    )}
                  </div>
                )}
              </form.Field>
            </div>
          )}
        </div>

        <form.Field name="countryCode">
          {(field) => {
            const selected = field.state.value ?? ""
            return (
              <div className="space-y-2">
                <Label htmlFor="country-code">{t("form.labels.country")}</Label>
                <Select
                  value={selected || "none"}
                  onValueChange={(value) => field.handleChange(value === "none" ? "" : value)}
                >
                  <SelectTrigger id="country-code" className="w-full">
                    <SelectValue>
                      {selected ? (
                        <CountryOption code={selected} label={getCountryOptions().find(c => c.code === selected)?.label ?? selected} />
                      ) : (
                        "—"
                      )}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">—</SelectItem>
                    {getCountryOptions().map(c => (
                      <SelectItem key={c.code} value={c.code}>
                        <CountryOption code={c.code} label={c.label} />
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )
          }}
        </form.Field>

        <form.Field name="totalSpaceGb">
          {(field) => (
            <div className="space-y-2">
              <Label htmlFor="total-space">{t("form.labels.totalSpace")}</Label>
              <div className="flex items-center gap-2">
                <Input
                  id="total-space"
                  type="number"
                  min="0"
                  step="any"
                  inputMode="decimal"
                  placeholder={t("form.placeholders.totalSpace")}
                  value={field.state.value ?? ""}
                  onChange={(e) => field.handleChange(e.target.value)}
                  onBlur={field.handleBlur}
                />
                <span className="text-sm text-muted-foreground">GB</span>
              </div>
              <FieldHelp>{t("form.labels.totalSpaceDescription")}</FieldHelp>
            </div>
          )}
        </form.Field>

        {!formId && (
          <div className="flex gap-2">
            <form.Subscribe
              selector={(state) => [state.canSubmit, state.isSubmitting]}
            >
              {([canSubmit, isSubmitting]) => (
                <Button
                  type="submit"
                  disabled={!canSubmit || isSubmitting || isCreating || isUpdating}
                >
                  {(isCreating || isUpdating) ? t("form.buttons.saving") : instance ? t("form.buttons.updateInstance") : t("form.buttons.addInstance")}
                </Button>
              )}
            </form.Subscribe>

            <Button
              type="button"
              variant="outline"
              onClick={onCancel}
            >
              {t("form.buttons.cancel")}
            </Button>
          </div>
        )}
      </form>

    </>
  )
}
