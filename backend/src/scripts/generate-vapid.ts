import webpush from 'web-push';

// Prints a VAPID key pair for Web Push. Copy the lines into backend/.env.
const keys = webpush.generateVAPIDKeys();
console.log(`VAPID_PUBLIC_KEY=${keys.publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${keys.privateKey}`);
console.log('VAPID_SUBJECT=mailto:security@your-campus.edu');
