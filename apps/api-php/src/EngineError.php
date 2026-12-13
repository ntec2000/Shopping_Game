<?php
declare(strict_types=1);

namespace Kkb;

final class EngineError extends \RuntimeException
{
    public function __construct(public readonly string $codeName, string $message)
    {
        parent::__construct($message);
    }
}
