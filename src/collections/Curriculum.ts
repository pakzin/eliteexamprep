import type { CollectionConfig } from 'payload'
import { readAnySignedIn, superAdminOnly } from './helpers'

const slugField = {
  name: 'slug',
  type: 'text',
  required: true,
  unique: true,
} as const

const writeOnlySuperAdmin = {
  read: readAnySignedIn,
  create: superAdminOnly,
  update: superAdminOnly,
  delete: superAdminOnly,
}

export const Qualifications: CollectionConfig = {
  slug: 'qualifications',
  admin: { useAsTitle: 'name', group: 'Curriculum' },
  fields: [{ name: 'name', type: 'text', required: true }, { ...slugField }],
  access: writeOnlySuperAdmin,
}

export const Boards: CollectionConfig = {
  slug: 'boards',
  admin: { useAsTitle: 'name', group: 'Curriculum' },
  fields: [
    { name: 'name', type: 'text', required: true },
    { ...slugField },
    { name: 'qualification', type: 'relationship', relationTo: 'qualifications', required: true },
  ],
  access: writeOnlySuperAdmin,
}

export const Subjects: CollectionConfig = {
  slug: 'subjects',
  admin: { useAsTitle: 'name', group: 'Curriculum' },
  fields: [
    { name: 'name', type: 'text', required: true },
    { ...slugField },
    { name: 'qualification', type: 'relationship', relationTo: 'qualifications', required: true },
    { name: 'board', type: 'relationship', relationTo: 'boards' },
  ],
  access: writeOnlySuperAdmin,
}

export const Topics: CollectionConfig = {
  slug: 'topics',
  admin: { useAsTitle: 'name', group: 'Curriculum' },
  fields: [
    { name: 'name', type: 'text', required: true },
    { ...slugField },
    { name: 'subject', type: 'relationship', relationTo: 'subjects', required: true },
    {
      name: 'syllabusWeight',
      type: 'number',
      required: true,
      min: 0,
      max: 100,
      admin: { description: 'Share of the syllabus, in percent.' },
    },
  ],
  access: writeOnlySuperAdmin,
}

export const Papers: CollectionConfig = {
  slug: 'papers',
  admin: { useAsTitle: 'slug', group: 'Curriculum' },
  fields: [
    { ...slugField },
    { name: 'board', type: 'relationship', relationTo: 'boards', required: true },
    { name: 'subject', type: 'relationship', relationTo: 'subjects', required: true },
    {
      name: 'session',
      type: 'select',
      required: true,
      options: ['May/June', 'Oct/Nov', 'Feb/Mar', 'Summer', 'Winter'],
    },
    { name: 'year', type: 'number', required: true, min: 2000, max: 2100 },
    { name: 'paperNumber', type: 'number', required: true, min: 1 },
    {
      name: 'officialUrl',
      type: 'text',
      admin: { description: 'Link to the official paper where linking is permitted.' },
    },
  ],
  access: writeOnlySuperAdmin,
}
