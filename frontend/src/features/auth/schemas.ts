import { z } from 'zod'

export const loginSchema = z.object({
  email: z.string().trim().min(1, 'Email is required.').email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
})

export type LoginFormValues = z.infer<typeof loginSchema>

export const forgotPasswordSchema = z.object({
  email: z.string().trim().min(1, 'Email is required.').email('Enter a valid email address.'),
})

export type ForgotPasswordFormValues = z.infer<typeof forgotPasswordSchema>

export const changePasswordSchema = z
  .object({
    current_password: z.string().min(1, 'Current password is required.'),
    password: z.string().min(8, 'New password must be at least 8 characters.').max(128),
    password_confirmation: z.string().min(1, 'Please confirm your new password.'),
  })
  .refine((data) => data.password !== data.current_password, {
    message: 'New password must be different from your current password.',
    path: ['password'],
  })
  .refine((data) => data.password === data.password_confirmation, {
    message: 'Passwords do not match.',
    path: ['password_confirmation'],
  })

export type ChangePasswordFormValues = z.infer<typeof changePasswordSchema>

const MAX_PHOTO_SIZE_BYTES = 2 * 1024 * 1024
const ACCEPTED_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']

export const registerSchema = z
  .object({
    photo: z
      .custom<File>((val) => val instanceof File, {
        message: 'Profile photo is required.',
      })
      .refine((file) => ACCEPTED_PHOTO_TYPES.includes(file.type), {
        message: 'Photo must be a JPG, PNG, or WebP image.',
      })
      .refine((file) => file.size <= MAX_PHOTO_SIZE_BYTES, {
        message: 'Photo must be 2 MB or smaller.',
      }),
    first_name: z.string().trim().min(1, 'First name is required.').max(100),
    middle_name: z.string().trim().max(100).optional(),
    last_name: z.string().trim().min(1, 'Last name is required.').max(100),
    school: z.string().trim().min(1, 'School is required.').max(255),
    course: z.string().trim().min(1, 'Course is required.').max(255),
    office_id: z
      .number({ message: 'Assigned office is required.' })
      .int('Assigned office is required.')
      .positive('Assigned office is required.'),
    contact_number: z
      .string()
      .trim()
      .max(30)
      .refine(
        (val) => {
          if (!val) return true;
          const localPart = val.replace(/^\+\d+\s*/, "");
          return localPart.replace(/\D/g, "").length >= 7;
        },
        { message: 'Enter a valid contact number.' },
      )
      .optional(),
    required_hours: z
      .number({ message: 'Required OJT hours must be a whole number.' })
      .int('Required OJT hours must be a whole number.')
      .min(1, 'Required OJT hours must be at least 1.')
      .max(5000, 'Required OJT hours cannot exceed 5000.'),
    start_date: z.string().min(1, 'Start date is required.'),
    expected_end_date: z.string().optional(),
    email: z.string().trim().min(1, 'Email is required.').email('Enter a valid email address.'),
    password: z.string().min(8, 'Password must be at least 8 characters.'),
    password_confirmation: z.string().min(1, 'Please confirm your password.'),
  })
  .refine((data) => data.password === data.password_confirmation, {
    message: 'Passwords do not match.',
    path: ['password_confirmation'],
  })
  .refine(
    (data) => !data.expected_end_date || data.expected_end_date >= data.start_date,
    {
      message: 'Expected end date must be on or after the start date.',
      path: ['expected_end_date'],
    },
  )

export type RegisterFormValues = z.infer<typeof registerSchema>
