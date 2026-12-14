import {defineField, defineType} from 'sanity'
import {ImageIcon} from '@sanity/icons/Image'

export const projectScreen = defineType({
  name: 'projectScreen',
  title: 'Screen',
  type: 'object',
  icon: ImageIcon,
  fields: [
    defineField({
      name: 'url',
      type: 'string',
      description: 'Public path, e.g. /images/stt-ts-design-engineering-markets.webp',
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: 'alt',
      type: 'string',
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: 'caption',
      type: 'string',
      description: 'Short label under the thumbnail and in the lightbox.',
    }),
    defineField({name: 'width', type: 'number'}),
    defineField({name: 'height', type: 'number'}),
  ],
  preview: {
    select: {title: 'caption', subtitle: 'url'},
  },
})
