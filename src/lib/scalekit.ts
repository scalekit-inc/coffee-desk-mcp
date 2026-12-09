import { Scalekit } from '@scalekit-sdk/node';
import { config } from '../config/config.js';
import { logger } from './logger.js';

// Single shared Scalekit instance
export const scalekit = new Scalekit(
  config.scalekitEnvironmentUrl, 
  config.scalekitClientId, 
  config.scalekitClientSecret
);

logger.info('Scalekit SDK initialized:', {
  envUrl: config.scalekitEnvironmentUrl,
  clientId: config.scalekitClientId?.substring(0, 10) + '...'
});