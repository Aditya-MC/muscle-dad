import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { APP_NAME } from '@muscle-dad/shared';

describe('smoke', () => {
  it('renders the app name', () => {
    render(<h1>{APP_NAME}</h1>);
    expect(screen.getByRole('heading')).toHaveTextContent('Muscle Dad');
  });
});
