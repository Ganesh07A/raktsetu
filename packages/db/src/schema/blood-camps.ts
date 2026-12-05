import {
  pgTable,
  text,
  timestamp,
  boolean,
  doublePrecision,
  index,
} from 'drizzle-orm/pg-core';

export const bloodCamps = pgTable(
  'blood_camps',
  {
    id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
    name: text('name').notNull(),
    organizerName: text('organizer_name').notNull(),
    organizerType: text('organizer_type', {
      enum: ['govt', 'red_cross', 'ngo', 'college', 'corporate'],
    })
      .default('ngo')
      .notNull(),
    occasion: text('occasion'),
    campDate: text('camp_date').notNull(),
    startTime: text('start_time').notNull(),
    endTime: text('end_time').notNull(),
    address: text('address').notNull(),
    city: text('city').notNull(),
    district: text('district').notNull(),
    state: text('state').notNull(),
    latitude: doublePrecision('latitude').notNull(),
    longitude: doublePrecision('longitude').notNull(),
    partnerBloodBank: text('partner_blood_bank'),
    contactPhone: text('contact_phone'),
    imageUrl: text('image_url'),
    isVerified: boolean('is_verified').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('blood_camps_state_district_idx').on(table.state, table.district),
    index('blood_camps_location_idx').on(table.latitude, table.longitude),
    index('blood_camps_date_idx').on(table.campDate),
  ]
);
