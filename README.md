
# Digital Bonik Payment API

Central Payment Verification System for Digital Bonik.

## Project Overview

This API connects the Payment App, Cloudflare Worker, Firebase Firestore and Gateway APK.

It manages payment requests and verification status.

## Architecture

Customer Payment App
        |
        v
Cloudflare Worker API
        |
        v
Firebase Firestore
        |
        v
Gateway APK
        |
        v
Payment Verification
        |
        v
Payment SUCCESS / FAILED

## Main Features

- Create Payment Request
- Generate Unique Request ID
- Store Payment Data in Firestore
- Fetch Pending Payment Requests
- Gateway Payment Verification
- Update Payment Status
- Check Payment Status
- Duplicate Transaction Protection
- API Authentication

## API Endpoints

### 1. Create Payment

POST /payment/create

### 2. Get Pending Payments

GET /gateway/pending

### 3. Verify Payment

POST /gateway/verify

### 4. Check Payment Status

GET /payment/status/{requestId}

## Firebase Collections

- paymentRequests
- verifiedTransactions

## Required Cloudflare Secrets

- FIREBASE_CLIENT_EMAIL
- FIREBASE_PRIVATE_KEY
- PAYMENT_APP_API_KEY
- GATEWAY_API_KEY

Never upload Firebase Private Keys or API Secrets to GitHub.

## Project Files

- worker.js
- wrangler.jsonc
- README.md

## Deployment

Deploy through Cloudflare Workers using GitHub integration.

## Security

Only authenticated applications and authorized gateway devices should access protected API endpoints.

Payment success must depend on verified transaction data.

## Project

Digital Bonik
Central Payment Verification API
