import { describe, expect, it } from 'bun:test';
import { app } from '../index';

describe('/api/v1/camps', () => {
  it('lists seeded blood donation camps', async () => {
    const res = await app.request('/api/v1/camps');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body.camps)).toBe(true);
    expect(body.totalCount).toBeGreaterThanOrEqual(6);
  });

  it('filters camps by coordinates and radius sorted by distance', async () => {
    const res = await app.request('/api/v1/camps?lat=28.6315&lng=77.2167&radiusKm=25');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.camps.length).toBeGreaterThanOrEqual(1);
    expect(body.camps[0].city).toBe('New Delhi');
    expect(body.camps[0].distanceKm).toBeLessThanOrEqual(25);
  });

  it('creates a new blood camp with valid payload', async () => {
    const res = await app.request('/api/v1/camps', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Community Life Saver Camp',
        organizerName: 'Pune Youth Club',
        organizerType: 'ngo',
        campDate: '2026-12-20',
        startTime: '09:00 AM',
        endTime: '04:00 PM',
        address: 'FC Road, Pune',
        city: 'Pune',
        district: 'Pune',
        state: 'Maharashtra',
        latitude: 18.5204,
        longitude: 73.8415,
      }),
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.camp.name).toBe('Community Life Saver Camp');
    expect(body.camp.id).toBeDefined();
  });

  it('dispatches a camp reminder via FCM mock mode', async () => {
    const res = await app.request('/api/v1/camps/camp-delhi-rotary-01/remind', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fcmToken: 'test-device-token', language: 'en' }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.channels.fcm).toBe('mock');
  });
});
