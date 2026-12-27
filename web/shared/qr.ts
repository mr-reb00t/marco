// The QR encoder lives in server/core/qr.js (the server draws the guest wifi's code with it); this keeps its address for
// the admin and the display.
export { encodeQr, qrSvg, qrSvgOf, unpackQr, type QrCode } from '../../server/core/qr.js';
